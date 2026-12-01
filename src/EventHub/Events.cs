using System.Security.Claims;
using Dapper;
using Microsoft.Data.Sqlite;
using static Access;

public static class Events
{
    public record Details(string Title,string Category,string Venue,string Description,long Starts,int Capacity);
    const string Summary="""
        SELECT e.id,e.title,e.category,e.venue,e.description,e.starts,e.capacity,e.status,e.owner,
        (SELECT count(*) FROM bookings WHERE eventId=e.id AND status='Confirmed') AS confirmed,
        (SELECT count(*) FROM bookings WHERE eventId=e.id AND status='Waitlisted') AS waitlisted,
        (SELECT count(*) FROM bookings WHERE eventId=e.id AND attended=1) AS attended
        FROM events e
        """;
    static Details Validate(Details d)
    {
        Check(d.Starts>Now && d.Starts<=253402300799,"Choose a future start time.");
        Check(d.Capacity is >0 and <=100000,"Capacity must be 1–100000.");
        return new(Field(d.Title,120,"Title"),Field(d.Category,60,"Category"),Field(d.Venue,180,"Venue"),
            Field(d.Description,3000,"Description"),d.Starts,d.Capacity);
    }
    static EventRow Find(SqliteConnection db,long id) =>
        db.QuerySingleOrDefault<EventRow>("SELECT * FROM events WHERE id=@id",new {id}) ?? throw new RequestError(404,"Event missing.");
    static void Own(EventRow e,ClaimsPrincipal p) =>
        Check(p.IsInRole("Admin") || (p.IsInRole("Organiser") && e.Owner==p.Id()),"Access denied.",403);
    static void Open(EventRow e) => Check(e.Status is "Draft" or "Published" && e.Starts>Now,"Event is closed.",409);
    static void Cancel(SqliteConnection db, Booking b, EventRow e)
    {
        Check(b.Status!="Cancelled","Booking already cancelled.",409);
        db.Execute("UPDATE bookings SET status='Cancelled',attended=0 WHERE id=@Id",b);
        Store.Notify(db,b.UserId,"Booking cancelled for " + e.Title);
    }
    public static long Book(SqliteConnection db,long eventId,long user)
    {
        var e=Find(db,eventId);
        Check(e.Status=="Published" && e.Starts>Now,"Registration is closed.",409);
        Check(db.ExecuteScalar<int>("SELECT count(*) FROM bookings WHERE eventId=@eventId AND userId=@user AND status!='Cancelled'",new {eventId,user})==0,"You already have an active booking.",409);
        int count=db.ExecuteScalar<int>("SELECT count(*) FROM bookings WHERE eventId=@eventId AND status='Confirmed'",new {eventId});
        var status=count<e.Capacity?"Confirmed":"Waitlisted";
        var id=db.ExecuteScalar<long>("INSERT INTO bookings(userId,eventId,status) VALUES(@user,@eventId,@status) RETURNING id",new {user,eventId,status});
        Store.Notify(db,user,$"{status} · {e.Title}");
        return id;
    }
    public static void Map(WebApplication app)
    {
        app.MapGet("/api/events",(Store s)=>{using var db=s.Open(); return db.Query(Summary+" WHERE status='Published' AND starts>@now ORDER BY starts",new {now=Now});});
        var api=app.MapGroup("/api").RequireAuthorization();
        api.MapGet("/bookings",(Store s,ClaimsPrincipal p)=>{using var db=s.Open();return db.Query("""
            SELECT b.id,b.status,b.eventId,b.attended,b.created,e.title,e.starts,e.venue FROM bookings b JOIN events e ON b.eventId=e.id
            WHERE userId=@id ORDER BY b.id DESC
            """,new {id=p.Id()});});
        api.MapPost("/events/{id:long}/book",(long id,Store s,ClaimsPrincipal p)=>s.Write(db=>Book(db,id,p.Id())))
            .RequireAuthorization(policy=>policy.RequireRole("Participant"));
        api.MapPost("/bookings/{id:long}/cancel",(long id,Store s,ClaimsPrincipal p)=>s.Write(db=>{
            var b=db.QuerySingleOrDefault<Booking>("SELECT * FROM bookings WHERE id=@id",new {id})??throw new RequestError(404,"Booking missing.");
            var e=Find(db,b.EventId);
            if(b.UserId!=p.Id()) Own(e,p);
            Open(e); Cancel(db,b,e); Store.FillSeats(db,e.Id);return Results.NoContent();
        }));
        api.MapGet("/notifications",(Store s,ClaimsPrincipal p)=>{using var db=s.Open();return db.Query("""
            SELECT message,created FROM notices WHERE userId=@id
            UNION ALL SELECT 'Coming up · '||e.title||' at '||e.venue,@now FROM bookings b JOIN events e ON e.id=b.eventId
            WHERE b.userId=@id AND b.status='Confirmed' AND e.status='Published'
            AND e.starts BETWEEN @now AND @now+3600*(SELECT reminderHours FROM settings)
            ORDER BY created DESC
            """,new {id=p.Id(),now=Now});});
        var staff=api.MapGroup("/manage").RequireAuthorization(policy=>policy.RequireRole("Admin","Organiser"));
        staff.MapGet("/events",(Store s,ClaimsPrincipal p)=>{using var db=s.Open();return db.Query(Summary+" WHERE status!='Deleted' AND (@admin=1 OR owner=@id) ORDER BY starts DESC",new {admin=p.IsInRole("Admin"),id=p.Id()});});
        staff.MapPost("/events",(Details body,Store s,ClaimsPrincipal p)=>s.Write(db=>{
            var d=Validate(body);
            return db.ExecuteScalar<long>("INSERT INTO events(owner,title,category,venue,description,starts,capacity) VALUES(@owner,@Title,@Category,@Venue,@Description,@Starts,@Capacity) RETURNING id",
                new {owner=p.Id(),d.Title,d.Category,d.Venue,d.Description,d.Starts,d.Capacity});
        }));
        staff.MapPut("/events/{id:long}",(long id,Details body,Store s,ClaimsPrincipal p)=>s.Write(db=>{
            var e=Find(db,id);Own(e,p);Open(e);var d=Validate(body);
            Check(d.Capacity>=db.ExecuteScalar<int>("SELECT count(*) FROM bookings WHERE eventId=@id AND status='Confirmed'",new {id}),"Capacity is below confirmed bookings.",409);
            db.Execute("UPDATE events SET title=@Title,category=@Category,venue=@Venue,description=@Description,starts=@Starts,capacity=@Capacity WHERE id=@id",
                new {id,d.Title,d.Category,d.Venue,d.Description,d.Starts,d.Capacity});
            Store.FillSeats(db,id);return Results.NoContent();
        }));
        staff.MapPost("/events/{id:long}/{action}",(long id,string action,Store s,ClaimsPrincipal p)=>s.Write(db=>{
            var e=Find(db,id);Own(e,p);Open(e);
            var status=action switch {
                "publish" when e.Status=="Draft"=>"Published",
                "cancel"=>"Cancelled",
                "delete" when e.Status=="Draft"=>"Deleted",
                _=>throw new RequestError(409,"Invalid lifecycle change. Published events may be cancelled.")};
            if(status=="Cancelled")
                foreach(var b in db.Query<Booking>("SELECT * FROM bookings WHERE eventId=@id AND status!='Cancelled'",new {id})) Cancel(db,b,e);
            return db.Execute("UPDATE events SET status=@status WHERE id=@id",new {id,status});
        }));
        staff.MapGet("/events/{id:long}/roster",(long id,Store s,ClaimsPrincipal p)=>{
            using var db=s.Open();Own(Find(db,id),p);
            return db.Query("SELECT b.id,u.name,u.email,b.status,b.attended FROM bookings b JOIN users u ON u.id=b.userId WHERE eventId=@id ORDER BY b.id",new {id});
        });
        staff.MapPost("/attendance/{id:long}/{present:bool}",(long id,bool present,Store s,ClaimsPrincipal p)=>s.Write(db=>{
            var b=db.QuerySingleOrDefault<Booking>("SELECT * FROM bookings WHERE id=@id",new {id})??throw new RequestError(404,"Booking missing.");
            Own(Find(db,b.EventId),p);Check(b.Status=="Confirmed","Only confirmed participants may check in.",409);
            return db.Execute("UPDATE bookings SET attended=@present WHERE id=@id",new {present,id});
        }));
        staff.MapGet("/dashboard",(Store s,ClaimsPrincipal p)=>{using var db=s.Open();return db.QuerySingle(
            "SELECT count(*) events,coalesce(sum(capacity),0) seats,coalesce(sum(confirmed),0) confirmed,coalesce(sum(waitlisted),0) waitlisted,coalesce(sum(attended),0) attended FROM ("+
            Summary+" WHERE status IN ('Draft','Published') AND (@admin=1 OR owner=@id))",new {admin=p.IsInRole("Admin"),id=p.Id()});});
    }
}
