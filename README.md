# FoundIt

A campus lost-property demo with ten fictional reports. The React screen sends descriptions to a local C server, which ranks matching reports and returns the details they share.

## Run on Windows

Use Node.js 22.12+ and Visual Studio 2022 Build Tools with the **Desktop development with C++** workload and a Windows SDK. Open two PowerShell terminals in the project directory.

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
