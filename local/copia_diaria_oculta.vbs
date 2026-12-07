' Lanza copia_de_seguridad.ps1 -Diaria sin abrir ventana (lo usa la tarea programada).
Set sh = CreateObject("WScript.Shell")
carpeta = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
WScript.Quit sh.Run("powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & carpeta & "\copia_de_seguridad.ps1"" -Diaria", 0, True)
