param([Parameter(Mandatory)][string]$Planilha)
# Gera docs/js/modelo_particularidades.js com o styles.xml e o theme1.xml da planilha oficial de particularidades do 1x1
# (só formatação, nenhum dado). Uso: .\modelo_particularidades.ps1 -Planilha "<caminho>\NN - PARTICULARIDADES - Acumulado mês.xlsx"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$fs = [IO.File]::Open($Planilha, 'Open', 'Read', 'ReadWrite'); $z = New-Object IO.Compression.ZipArchive($fs)
$ler = { param($n) $r = New-Object IO.StreamReader($z.GetEntry($n).Open()); $t = $r.ReadToEnd(); $r.Close(); $t -replace "`r?`n", '' }
$st = & $ler 'xl/styles.xml'; $th = & $ler 'xl/theme/theme1.xml'; $z.Dispose(); $fs.Close()
$cab = (Get-Content (Join-Path $PSScriptRoot '..\..\docs\js\modelo_particularidades.js') -Encoding UTF8 | Select-Object -First 4) -join "`n"
$js = "$cab`nexport const ESTILOS_PART = " + (ConvertTo-Json $st -Compress) + ";`nexport const TEMA_PART = " + (ConvertTo-Json $th -Compress) + ";`n"
[IO.File]::WriteAllText((Join-Path $PSScriptRoot '..\..\docs\js\modelo_particularidades.js'), $js, (New-Object Text.UTF8Encoding $false))