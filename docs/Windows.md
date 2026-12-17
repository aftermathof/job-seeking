# Windows 桌面版

完成下方安装后，双击桌面「Offer来」。启动器会复用或启动本机 Node 服务，再打开 Pake 窗口。用 Alt + ← / → 后退和前进。关闭窗口后服务保留到注销或关机。桌面版与网页版共用项目目录、简历和配置。移动项目后需要重新创建快捷方式，请保留 `workspace/desktop` 和 Node.js。

首次安装请先在项目根目录运行 `npm.cmd ci`。前端更新只需 `npm run build` 后刷新窗口。以下为本机重建桌面入口的 PowerShell 步骤，需 Rust GNU、MinGW、WebView2 和 .NET Framework 4，先退出现有桌面窗口。

```powershell
node scripts/desktop-icons.mjs
npm.cmd run build
npm.cmd install --prefix workspace/desktop pake-cli@3.22.0
$env:Path = "$HOME\.cargo\bin;" + $env:Path
$env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\OfferLaiCargoTarget"
Push-Location workspace/desktop
# MinGW windres 需要无空格的构建目录和 ASCII 图标资源名。仅调整项目私有的 Pake CLI。
node -e "const fs=require('fs'),p='node_modules/pake-cli/dist/cli.js';fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace('return generateSafeFilename(name).toLowerCase();','return generateSafeFilename(name).toLowerCase().replaceAll(String.fromCharCode(0x6765),\x27lai\x27);'))"
node -e "const fs=require('fs'),p='node_modules/pake-cli/src-tauri/capabilities/default.json',c=JSON.parse(fs.readFileSync(p));c.permissions=[...new Set([...c.permissions,'core:window:allow-is-maximized'])];fs.writeFileSync(p,JSON.stringify(c,null,2));"
.\node_modules\.bin\pake.cmd http://127.0.0.1:5173 --name "Offer来" --identifier com.offerlaistudio.workbench --icon "$PWD\offer.ico" --maximize --width 1440 --height 920 --min-width 780 --min-height 540 --hide-window-decorations --windows-toolchain gnu --installer-language zh-CN --keep-binary
# 如果 WiX 因中文代码页失败，已编译的 EXE 仍可直接配合启动器使用。
$release = "$env:CARGO_TARGET_DIR\x86_64-pc-windows-gnu\release"
Copy-Item "$release\pake-offer来.exe" .\Offer来.exe
Copy-Item "$release\WebView2Loader.dll" .
New-Item -ItemType Directory -Force png,resources | Out-Null
Copy-Item "$release\png\offerlai_256.ico" .\png
Copy-Item "$release\resources\icon.ico" .\resources
Pop-Location
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\install-desktop.ps1
```
