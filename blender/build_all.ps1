$bl = 'C:\Users\Buildly\AppData\Local\Microsoft\WindowsApps\BlenderFoundation.Blender_ppwjx1n5r4v9t\blender-launcher.exe'
foreach ($n in $args) { Start-Process -FilePath $bl -ArgumentList '-b','-P','C:\Deadwater\blender\mpfb_build.py','--',$n -Wait -NoNewWindow; Start-Sleep -Seconds 12 }
