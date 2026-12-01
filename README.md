# FoundIt

A campus lost-property register with public search and a staff inventory. The React interface connects to a Windows C server using SQLite.

## Run a local pilot

Start with the Windows requirements below. Build the backend, generate a staff access key, and start the server with a dedicated pilot database. Keep the generated key in a password manager or another private location before closing the terminal.

```powershell
.\backend\build.cmd
$env:FOUNDIT_DB = Join-Path (Get-Location) 'pilot.foundit.sqlite3'
$env:FOUNDIT_STAFF_KEY = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
.\backend\build\foundit.exe
```

Start Vite in the second terminal with the commands below. Open <http://127.0.0.1:5173> and choose **Pickup desk staff**. Use the value of `FOUNDIT_STAFF_KEY` as the access key. Staff can record brought-in items, find available and returned inventory by FI reference, and confirm a return after verifying ownership. Students can search actual reports by description or FI reference.

Use the same database path and a configured staff key on restarts. A pilot database requires a key at startup. Restart with a new key to rotate shared access. The app holds the key in browser memory while the staff workspace is open. **Lock desk**, leaving the workspace, or reloading clears it. Treat this as a local, single-desk pilot with shared staff access. Campus-wide access would need managed identities, HTTPS hosting, and campus-specific pickup locations.

## Try the sample workflow

1. After dropping an item at a desk, choose **Report a found item**. Enter a public title, category, color, found location, date, and pickup desk. Keep a distinctive detail private for the ownership check.
2. Share the public **FI reference** with the person looking for the item. Give the **private return receipt** to the desk holding it. The intake tab retains a copy for the current browser session.
3. Search by description or FI reference to find pickup instructions. Search ranks available submitted reports first and shows labeled samples only when there are no matching submitted reports.
4. At handover, the owner gives the FI reference and describes a private detail. The desk chooses **Record a return**, checks the receipt against the item, and confirms collection. The item leaves description searches. Looking up its FI reference shows that it was returned.

## Run on Windows

Use Node.js 22.12+, Windows with WinSQLite 3.38 or later (JSON support), and Visual Studio 2022 Build Tools with the **Desktop development with C++** workload and a Windows SDK. Open two PowerShell terminals in the project directory.

In the first terminal, build and start the C server.

```powershell
.\backend\build.cmd
.\backend\build\foundit.exe
```

In the second terminal, install the frontend dependencies and start Vite.

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Open <http://127.0.0.1:5173> and choose **Earbuds near canteen**. The Cafeteria report should appear first, with Item, Location, and Color tags. Vite proxies searches to the C server at port 8080. Use Ctrl+C in each terminal to stop it.

To check the API directly, run the following command from PowerShell.

```powershell
curl.exe -H "Content-Type: text/plain; charset=utf-8" --data-binary "black earbuds near canteen" http://127.0.0.1:8080/match
```

Search for `silver key near main gate` to see the found date and pickup desk. Try `black near library` for help naming an item.

Submitted reports and their receipts are stored in `foundit.sqlite3` in the server's working directory. Start the server from the same directory to reopen the register, or set `FOUNDIT_DB` to a fixed database path. Keep the database private to the desk. Access to the running app is local to this computer.

## Run the acceptance suite

After installing frontend dependencies, run this command from the project root. The browser checks use the installed Microsoft Edge browser.

```powershell
npm.cmd --prefix frontend test
```

The suite builds a temporary C executable and starts its own C and Vite servers on available loopback ports. It checks ranking, UTF-8 limits, the 375-pixel search screen, and return handling across restarts. It also verifies that the pilot inventory and desk actions require a staff key and that a pilot database refuses to open without one. 
