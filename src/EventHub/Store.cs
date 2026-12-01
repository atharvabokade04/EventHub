using Dapper;
using Microsoft.Data.Sqlite;

public sealed class Store(string path)
{
    public SqliteConnection Open()
    {
        var db = new SqliteConnection(new SqliteConnectionStringBuilder {
            DataSource = path, ForeignKeys = true, DefaultTimeout = 30
        }.ToString());
        db.Open();
        return db;
    }

    // BEGIN IMMEDIATE acquires the writer lock before reading seat counts.
    public T Write<T>(Func<SqliteConnection, T> work)
    {
        using var db = Open();
        using var tx = db.BeginTransaction(deferred: false);
        var result = work(db);
        tx.Commit();
        return result;
    }

    public void Initialize() => Write(db => db.Execute("""
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          hash TEXT NOT NULL, recovery TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
          role TEXT NOT NULL CHECK(role IN ('Participant','Organiser','Admin')));
        CREATE TABLE IF NOT EXISTS events (
          id INTEGER PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users, title TEXT NOT NULL,
          category TEXT NOT NULL, venue TEXT NOT NULL, description TEXT NOT NULL,
          starts INTEGER NOT NULL, capacity INTEGER NOT NULL CHECK(capacity>0),
          status TEXT NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft','Published','Cancelled','Deleted')));
        CREATE TABLE IF NOT EXISTS bookings (
          id INTEGER PRIMARY KEY, userId INTEGER NOT NULL REFERENCES users, eventId INTEGER NOT NULL REFERENCES events,
          status TEXT NOT NULL CHECK(status IN ('Confirmed','Waitlisted','Cancelled')),
          attended INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL DEFAULT(unixepoch()));
        CREATE UNIQUE INDEX IF NOT EXISTS active_booking ON bookings(eventId,userId) WHERE status!='Cancelled';
        CREATE INDEX IF NOT EXISTS queue ON bookings(eventId,status,id);
        CREATE TABLE IF NOT EXISTS notices (
          id INTEGER PRIMARY KEY, userId INTEGER NOT NULL REFERENCES users, message TEXT NOT NULL,
          created INTEGER NOT NULL DEFAULT(unixepoch()));
        CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), organization TEXT NOT NULL, reminderHours INTEGER NOT NULL);
        INSERT OR IGNORE INTO settings VALUES (1,'XYZ Events Pvt Ltd',24);
        PRAGMA user_version=1;
        """));

    public static void Notify(SqliteConnection db, long user, string message) =>
        db.Execute("INSERT INTO notices(userId,message) VALUES(@user,@message)", new { user, message });

    public static void FillSeats(SqliteConnection db, long eventId)
    {
        var room = db.QuerySingle<int>("""
            SELECT capacity-(SELECT count(*) FROM bookings WHERE eventId=e.id AND status='Confirmed')
            FROM events e WHERE id=@eventId
            """, new { eventId });
        var queue = db.Query<Booking>("SELECT * FROM bookings WHERE eventId=@eventId AND status='Waitlisted' ORDER BY id LIMIT @room",new { eventId,room });
        foreach (var next in queue)
        {
            db.Execute("UPDATE bookings SET status='Confirmed' WHERE id=@Id",next);
            Notify(db,next.UserId,"A seat opened up. Your booking is confirmed for " + db.ExecuteScalar<string>("SELECT title FROM events WHERE id=@eventId", new {eventId}));
        }
    }
}
public sealed class Account
{
    public long Id {get;set;}
    public string Name {get;set;} = "";
    public string Email {get;set;} = "";
    public string Role {get;set;} = "";
    public string Hash {get;set;} = "";
    public string Recovery {get;set;} = "";
    public int Version {get;set;}
    public object Profile() => new {Id,Name,Email,Role};
}
public sealed class Booking
{
    public long Id {get;set;}
    public long UserId {get;set;}
    public long EventId {get;set;}
    public string Status {get;set;} = "";
    public int Attended {get;set;}
}
public sealed class EventRow
{
    public long Id {get;set;}
    public long Owner {get;set;}
    public long Starts {get;set;}
    public string Status {get;set;} = "";
    public string Title {get;set;} = "";
    public int Capacity {get;set;}
}
public sealed class RequestError(int status,string message) : Exception(message)
{
    public int Status => status;
}
