# EventHub

An individual .NET capstone for XYZ Events Pvt Ltd. EventHub replaces spreadsheet registrations with a searchable event directory, role-specific workspaces, capacity controls, participant notifications and attendance reports.

## Open a working demo

[Launch EventHub in GitHub Codespaces](https://codespaces.new/atharvabokade04/EventHub). In the codespace terminal run `bash scripts/demo.sh` and open the private preview of port 5080. Use the administrator email and private password file shown in that terminal. The walkthrough video is also downloadable as **EventHub-Walkthrough** under a successful Actions run. It shows the actual app running with fictional records.

## Run locally

Install the .NET 10 SDK. In PowerShell, from the repository root:

```powershell
$env:ASPNETCORE_ENVIRONMENT = "Development"
$env:ADMIN_EMAIL = Read-Host "First administrator email"
$env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new("", (Read-Host "Administrator password, 12–128 characters" -AsSecureString)).Password
dotnet run --project src/EventHub --urls http://localhost:5080
```

Open http://localhost:5080. Sign in with the administrator you just created. Remove the bootstrap environment variables after the first successful start. Register a second account, open **Admin** as the administrator and assign that account the **Organiser** role. Sign back in as the organiser, create a draft and publish it. The catalogue starts empty. Open a separate browser profile to try participant registration. Keep the recovery code shown at signup.

## Capabilities

| Role | Actions |
| --- | --- |
| Participant | Register, recover password, edit profile, search and filter events, book, join the waitlist, cancel, view history and read in-app reminders |
| Event Organiser | Create, categorise, edit, publish, cancel events, delete drafts, manage own rosters, check in attendees and track capacity |
| Super Admin (Admin) | Manage account roles, configure organization and reminder window, manage all events and inspect aggregate and per-event attendance |

## Architecture

A responsive same-origin JavaScript SPA calls an ASP.NET Core Web API. Accounts.cs handles identity and access, Events.cs handles lifecycle, bookings and reports, and Store.cs owns version-one SQLite schema initialization, transactions and FIFO promotion. Dapper binds queries. SQLite is intended for a single application instance, with persistent storage outside the deployed code. Browser history navigation works with hash routes.

Passwords use ASP.NET Identity’s password hasher. Signed JWTs expire after one hour. The API validates the account version and role on authenticated requests. Resetting a password or changing a role invalidates old tokens. A one-time recovery code is stored as a digest and rotated after use. Signup always creates a participant. The bootstrap admin can generate a recovery code under Profile. The UI keeps the session token in session storage. Deploy with HTTPS.

An immediate write transaction serializes concurrent registrations. A partial unique index enforces one active booking per event and participant. Cancellations preserve the historical record. Seat releases and capacity increases promote the oldest active waitlisted bookings within the same transaction. Cancellation of an event cancels all active bookings and records notifications. Start times use UTC epoch seconds and display in the browser’s time zone. Event reminders appear in the in-app inbox during the configured window. The dashboard aggregates draft and published events. Per-event rosters retain cancelled bookings.

## Verify and demonstrate

```sh
dotnet test EventHub.slnx -c Release
```

The GitHub Actions workflow restores, builds, runs concurrency and queue tests, exercises real HTTP journeys against a temporary database, and publishes a deployment artifact. The main-branch deployment job activates when the web app name is configured.

- [Azure deployment and verification](docs/Azure.md)
- [Six-minute demonstration walkthrough](docs/Walkthrough.md)
