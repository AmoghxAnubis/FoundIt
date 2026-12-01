# FoundIt

A local campus lost-property register. Record items held at a pickup desk, search for available items, and close reports at handover. The React interface connects to a Windows C server using SQLite. Ten labeled fictional reports let you try search before recording an item.

## Use the desk workflow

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

The suite builds a temporary C executable and starts its own C and Vite servers on available loopback ports. It checks ranking, aliases, reason tags, UTF-8 byte limits, split requests, and the 375-pixel search screen. It also stops and restarts its C server to exercise Retry.
