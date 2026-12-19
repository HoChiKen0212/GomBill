# Assets

| File | Dùng cho |
|---|---|
| `icon-source.svg` | Nguồn icon app: nền tím "Wash" + Mascot (giống `src/shared/ui/Artwork.tsx`). Sửa icon thì sửa file này. |
| `icon.png` | Icon 1024×1024, RGB không trong suốt (Apple từ chối icon có alpha). `app.config.ts › icon` trỏ tới file này. |

## Xuất lại `icon.png` từ SVG (Windows, không cần cài thêm gì)

Dùng Edge chạy ẩn để chụp SVG ở đúng 1024×1024 (PowerShell, ở thư mục `frontend/assets`):

```powershell
$dir = (Get-Location).Path; $tmp = "$env:TEMP\gombill-icon"; New-Item -ItemType Directory -Force $tmp | Out-Null
Set-Content "$tmp\icon.html" "<style>html,body{margin:0;overflow:hidden}img{display:block;width:1024px;height:1024px}</style><img src='file:///$($dir -replace '\\','/')/icon-source.svg'>"
Start-Process "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe" -Wait -ArgumentList "--headless=new","--disable-gpu","--hide-scrollbars","--force-device-scale-factor=1","--window-size=1024,1024","--allow-file-access-from-files","--user-data-dir=$tmp\profile","--screenshot=$dir\icon.png","file:///$($tmp -replace '\\','/')/icon.html"
```
