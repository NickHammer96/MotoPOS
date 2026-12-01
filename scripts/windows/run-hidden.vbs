' Chay start-motopos.bat o che do an (khong hien cua so den)
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run """" & dir & "\start-motopos.bat""", 0, False
