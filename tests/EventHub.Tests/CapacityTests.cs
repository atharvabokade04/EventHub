using Dapper;
using Xunit;

public sealed class CapacityTests : IDisposable
{
    readonly string folder=Directory.CreateTempSubdirectory().FullName;
    readonly Store store;
    public CapacityTests()
    {
        store=new(Path.Combine(folder,"test.db"));
        store.Initialize();
        store.Write(db=>db.Execute("""
            INSERT INTO users(id,name,email,hash,recovery,role) VALUES
            (1,'Host','host@example.test','','','Organiser'),(2,'First','a@example.test','','','Participant'),
            (3,'Second','b@example.test','','','Participant'),(4,'Third','c@example.test','','','Participant');
            INSERT INTO events(id,owner,title,category,venue,description,starts,capacity,status)
            VALUES(1,1,'Workshop','Technology','Studio','Test',unixepoch()+3600,1,'Published');
            """));
    }
    long Book(long user)=>store.Write(db=>Events.Book(db,1,user));
    [Fact] public async Task ConcurrentRequestsShareOneSeat()
    {
        await Task.WhenAll(Task.Run(()=>Book(2)),Task.Run(()=>Book(3)));
        using var db=store.Open();
        Assert.Equal(new[]{"Confirmed","Waitlisted"},db.Query<string>("SELECT status FROM bookings ORDER BY status").ToArray());
    }
    [Fact] public void DuplicateRequestRollsBack()
    {
        Book(2);
        Assert.Equal(409,Assert.Throws<RequestError>(()=>Book(2)).Status);
        using var db=store.Open();
        Assert.Equal(1,db.ExecuteScalar<int>("SELECT count(*) FROM bookings"));
    }
    [Fact] public void PromotionUsesQueueOrder()
    {
        Book(2);Book(3);Book(4);
        store.Write(db=>{
            db.Execute("UPDATE bookings SET status='Cancelled' WHERE userId=2");
            Store.FillSeats(db,1);
            return 0;
        });
        using var db=store.Open();
        Assert.Equal(new[]{"Cancelled","Confirmed","Waitlisted"},db.Query<string>("SELECT status FROM bookings ORDER BY id").ToArray());
    }
    public void Dispose(){Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();Directory.Delete(folder,true);}
}
