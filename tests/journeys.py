"""Black-box smoke test against a new CI instance (stdlib only)."""
import json
import os
import urllib.error
import urllib.request

base = os.environ.get("BASE_URL", "http://127.0.0.1:5080") + "/api"
password = os.environ["ADMIN_PASSWORD"]

def api(path, method="GET", data=None, token=None, expected=200):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(base + path, method=method, headers=headers,
                                 data=json.dumps(data).encode() if data is not None else None)
    try:
        response = urllib.request.urlopen(req)
    except urllib.error.HTTPError as exc:
        response = exc
    with response:
        raw = response.read()
        assert response.status == expected, (path, expected, response.status, raw)
        return json.loads(raw) if raw else None

def login(email):
    return api("/auth/login", "POST", dict(email=email, password=password))["token"]

def register(name):
    email = name + "@example.test"
    recovery = api("/auth/register", "POST", dict(name=name, email=email, password=password))
    return email, login(email), recovery["recoveryCode"]

admin = login(os.environ["ADMIN_EMAIL"])
email, old, _ = register("organiser")
uid = api("/me", token=old)["id"]
api("/admin/users/" + str(uid), "PUT", {"role":"Organiser"}, admin)
api("/me", token=old, expected=401)
host = login(email)
_, alice, _ = register("alice")
bob_email, bob, code = register("bob")
api("/admin/users", token=alice, expected=403)
import time
event = dict(title="Design Systems Workshop", category="Workshop", venue="Studio 04",
             description="A hands-on design systems session.", starts=int(time.time())+3600,capacity=1)
eid = str(api("/manage/events","POST",event,host))
manage = "/manage/events/" + eid
api(manage+"/publish","POST",token=host)
book = "/events/" + eid + "/book"
first = api(book,"POST",token=alice)
second = api(book,"POST",token=bob)
api(book,"POST",token=alice,expected=409)
assert api("/bookings",token=bob)[0]["status"] == "Waitlisted"
api("/bookings/"+str(first)+"/cancel","POST",token=bob,expected=403)
api("/bookings/"+str(first)+"/cancel","POST",token=alice,expected=204)
assert api("/bookings",token=bob)[0]["status"] == "Confirmed"
assert any("Coming up" in n["message"] for n in api("/notifications",token=bob))
api("/manage/attendance/"+str(second)+"/true","POST",token=host)
assert api("/manage/dashboard",token=admin)["attended"] == 1
api(manage+"/cancel","POST",token=host)
assert api("/bookings",token=bob)[0]["status"] == "Cancelled"
api("/auth/reset","POST",dict(email=bob_email,password=password,code=code))
api("/auth/reset","POST",dict(email=bob_email,password=password,code=code),expected=400)
api("/me",token=bob,expected=401)
print("Role, booking, reminder, attendance and recovery journeys passed.")
