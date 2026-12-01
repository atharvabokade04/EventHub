using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using Dapper;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);
var folder = builder.Configuration["EVENTHUB_DATA"] ?? Path.Combine(builder.Environment.ContentRootPath,"data");
Directory.CreateDirectory(folder);
var store = new Store(Path.Combine(folder,"events.db"));
store.Initialize();
var secret = builder.Configuration["JWT_KEY"];
if (string.IsNullOrEmpty(secret) && builder.Environment.IsDevelopment())
    secret = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48));
if (Encoding.UTF8.GetByteCount(secret ?? "") < 32) throw new InvalidOperationException("Set JWT_KEY to a random secret of at least 32 bytes.");
var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret!));
builder.Services.AddSingleton(store);
builder.Services.AddSingleton(key);
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o => {
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new() {
        ValidIssuer="EventHub",ValidAudience="EventHub.Web",IssuerSigningKey=key,
        ValidateIssuer=true,ValidateAudience=true,ValidateLifetime=true,ValidateIssuerSigningKey=true,
        ValidAlgorithms=[SecurityAlgorithms.HmacSha256], RoleClaimType="role", ClockSkew=TimeSpan.FromSeconds(10)
    };
    o.Events = new() { OnTokenValidated = context => {
        var p = context.Principal!;
        using var db = store.Open();
        var valid = db.ExecuteScalar<int>("SELECT count(*) FROM users WHERE id=@id AND version=@version AND role=@role",
            new { id=p.FindFirstValue("sub"), version=p.FindFirstValue("ver"), role=p.FindFirstValue("role") });
        if(valid==0) context.Fail("Session expired.");
        return Task.CompletedTask;
    }};
});
builder.Services.AddAuthorization();
builder.Services.AddRateLimiter(o => {
    o.RejectionStatusCode=429;
    o.AddPolicy("credentials", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Connection.RemoteIpAddress?.ToString() ?? "local", _ => new FixedWindowRateLimiterOptions {
            PermitLimit=30, Window=TimeSpan.FromMinutes(1)
        }));
});
Accounts.Bootstrap(store,builder.Configuration);
var app = builder.Build();
app.Use(async (ctx,next) => {
    ctx.Response.Headers["X-Content-Type-Options"]="nosniff";
    ctx.Response.Headers["Content-Security-Policy"]="default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
    if(ctx.Request.Path.StartsWithSegments("/api")) ctx.Response.Headers.CacheControl="no-store";
    try { await next(); }
    catch(RequestError e) { ctx.Response.StatusCode=e.Status; await ctx.Response.WriteAsJsonAsync(new { error=e.Message }); }
});
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapGet("/health", (Store s) => { using var db=s.Open(); return new {status=db.ExecuteScalar<int>("SELECT 1")==1 ? "healthy":"unavailable"}; });
Accounts.Map(app);
Events.Map(app);
app.Run();

public static class Access
{
    public static long Id(this ClaimsPrincipal p) => long.Parse(p.FindFirstValue("sub")!);
    public static long Now => DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    public static void Check(bool ok,string message,int status=400) { if(!ok) throw new RequestError(status,message); }
    public static string Field(string? input,int max,string label)
    {
        var value=input?.Trim() ?? "";
        Check(value.Length>0 && value.Length<=max,$"{label} must contain 1–{max} characters.");
        return value;
    }
}
public partial class Program { }
