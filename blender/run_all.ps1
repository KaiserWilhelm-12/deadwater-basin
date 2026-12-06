$bl = 'C:\Users\Buildly\AppData\Local\Microsoft\WindowsApps\BlenderFoundation.Blender_ppwjx1n5r4v9t\blender-launcher.exe'
foreach ($n in $args) {
  $o = "C:\Deadwater\blender\renders_tmp\${n}_f"
  Start-Process -FilePath $bl -ArgumentList '-b','-P','C:\Deadwater\blender\run_m.py','--',$n,$o -Wait -NoNewWindow
  Start-Sleep -Seconds 8
}
