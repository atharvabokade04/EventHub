using System.Security.Claims;
using System.Security.Cryptography;
using System.IdentityModel.Tokens.Jwt;
using System.Net.Mail;
using Dapper;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.IdentityModel.Tokens;
using static Access;

public static class Accounts
{
    static readonly PasswordHasher<Account> Hasher = new();
    static readonly Account Dummy = new();
    static readonly string DummyHash=Hasher.HashPassword(Dummy,Guid.NewGuid().ToString());
    public record Signup(string Name,string Email,string Password);
    public record Login(string Email,string Password);
    public record Reset(string Email,string Code,string Password);
    public record ProfileEdit(string Name);
    public record RoleEdit(string Role);
    public record Config(string Organization,int ReminderHours);

    static string NewCode() => Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
    static string Digest(string code) => Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(code)));
    static string Password(string? p)
    {
        Check(p is {Length:>=12 and <=128},"Use a password with 12–128 characters.");
        return p!;
    }
    static object Create(SqliteConnection db,Signup body,string role)
    {
        var email=Field(body.Email,254,"Email").ToLowerInvariant();
        Check(MailAddress.TryCreate(email,out var address) && address.Address==email,"Enter a valid email.");
        var name=Field(body.Name,80,"Name");
        var hash=Hasher.HashPassword(Dummy,Password(body.Password));
        Check(db.ExecuteScalar<int>("SELECT count(*) FROM users WHERE email=@email",new {email})==0,"Email already registered.",409);
        var code=NewCode();
        db.Execute("INSERT INTO users(name,email,hash,recovery,role) VALUES(@name,@email,@hash,@recovery,@role)",new {name,email,hash,recovery=Digest(code),role});
        return new {recoveryCode=code};
    }
    public static void Bootstrap(Store s,IConfiguration cfg)
    {
        if(cfg["ADMIN_EMAIL"] is not string email || cfg["ADMIN_PASSWORD"] is not string password) return;
        s.Write(db => db.ExecuteScalar<int>("SELECT count(*) FROM users WHERE role='Admin'")==0
            ? Create(db,new("Administrator",email,password),"Admin") : new { });
    }
    public static void Map(WebApplication app)
    {
        var auth=app.MapGroup("/api/auth").RequireRateLimiting("credentials");
        auth.MapPost("/register",(Signup body,Store s) => s.Write(db=>Create(db,body,"Participant")));
        auth.MapPost("/login",(Login body,Store s,SymmetricSecurityKey key) => {
            using var db=s.Open();
            var a=db.QuerySingleOrDefault<Account>("SELECT * FROM users WHERE email=@email",new {email=body.Email?.Trim()});
            var result=Hasher.VerifyHashedPassword(a??Dummy,a?.Hash??DummyHash,body.Password??"");
            Check(a!=null && result!=PasswordVerificationResult.Failed,"Incorrect email or password.",401);
            var token=new JwtSecurityToken("EventHub","EventHub.Web",[new("sub",a!.Id.ToString()),new("role",a.Role),new("ver",a.Version.ToString())],
                expires:DateTime.UtcNow.AddHours(1),signingCredentials:new(key,SecurityAlgorithms.HmacSha256));
            return new {token=new JwtSecurityTokenHandler().WriteToken(token), user=a.Profile()};
        });
        auth.MapPost("/reset",(Reset body,Store s)=>s.Write(db=>{
            var code=NewCode();
            var hash=Hasher.HashPassword(Dummy,Password(body.Password));
            var updated=db.Execute("UPDATE users SET hash=@hash,recovery=@next,version=version+1 WHERE email=@email AND recovery=@old",
                new {hash,next=Digest(code),email=body.Email?.Trim(),old=Digest(body.Code?.Trim()??"")});
            Check(updated==1,"Invalid email or recovery code.",400);
            return new {recoveryCode=code};
        }));
        var api=app.MapGroup("/api").RequireAuthorization();
        api.MapGet("/me",(ClaimsPrincipal p,Store s)=>{using var db=s.Open(); return db.QuerySingle<Account>("SELECT * FROM users WHERE id=@id",new {id=p.Id()}).Profile();});
        api.MapPut("/me",(ProfileEdit body,ClaimsPrincipal p,Store s)=>s.Write(db=>db.Execute("UPDATE users SET name=@name WHERE id=@id",new {name=Field(body.Name,80,"Name"),id=p.Id()})));
        api.MapPost("/me/recovery",(ClaimsPrincipal p,Store s)=>s.Write(db=>{
            var code=NewCode();
            db.Execute("UPDATE users SET recovery=@digest WHERE id=@id",new {digest=Digest(code),id=p.Id()});
            return new {recoveryCode=code};
        }));
        var admin=api.MapGroup("/admin").RequireAuthorization(policy=>policy.RequireRole("Admin"));
        admin.MapGet("/users",(Store s)=>{using var db=s.Open();return db.Query("SELECT id,name,email,role FROM users ORDER BY name");});
        admin.MapPut("/users/{id:long}",(long id,RoleEdit body,ClaimsPrincipal p,Store s)=>s.Write(db=>{
            Check(id!=p.Id(),"You cannot change your own role.");
            Check(body.Role is "Admin" or "Organiser" or "Participant","Unknown role.");
            int count=db.Execute("UPDATE users SET role=@Role,version=version+1 WHERE id=@id",new {body.Role,id});
            Check(count==1,"Account missing.",404);return count;
        }));
        app.MapGet("/api/settings",(Store s)=>{using var db=s.Open();return db.QuerySingle("SELECT organization,reminderHours FROM settings");});
        admin.MapPut("/settings",(Config body,Store s)=>s.Write(db=>{
            Check(body.ReminderHours is >=1 and <=168,"Reminder window must be 1–168 hours.");
            return db.Execute("UPDATE settings SET organization=@org,reminderHours=@ReminderHours",new {org=Field(body.Organization,100,"Organization"),body.ReminderHours});
        }));
    }
}
