// Lector completo de equipos para Windows. La app lo entrega como un archivo .bat: el técnico lo ejecuta en la PC
// del cliente (doble clic), genera "Equipo-<nombre>.json" en el Escritorio y ese archivo se importa en el módulo
// "Leer equipos". Solo LEE datos del equipo (no instala nada ni envía información a internet).
// Los textos son sin tildes a propósito: la consola de Windows no las muestra bien.
const PS = String.raw`$ErrorActionPreference='SilentlyContinue'
Write-Host ''
Write-Host 'Leyendo el equipo, espera unos segundos...'
function Cap($b){ if($b){ [math]::Round($b/1GB,1) } else { $null } }
$cs=Get-CimInstance Win32_ComputerSystem
$bios=Get-CimInstance Win32_BIOS
$bb=Get-CimInstance Win32_BaseBoard
$os=Get-CimInstance Win32_OperatingSystem
$enc=Get-CimInstance Win32_SystemEnclosure
$cpus=@(Get-CimInstance Win32_Processor)
$mem=@(Get-CimInstance Win32_PhysicalMemory)
$gpus=@(Get-CimInstance Win32_VideoController)
$disks=@(Get-CimInstance Win32_DiskDrive)
$pds=@(Get-PhysicalDisk)
$nets=@(Get-CimInstance Win32_NetworkAdapterConfiguration | Where-Object { $_.IPEnabled })
$bat=@(Get-CimInstance Win32_Battery)
$lap=@(8,9,10,11,12,14,18,21,30,31,32)
$isLaptop=$false
foreach($t in $enc.ChassisTypes){ if($lap -contains [int]$t){ $isLaptop=$true } }
$ddr=@{20='DDR';21='DDR2';24='DDR3';26='DDR4';27='LPDDR';28='LPDDR2';29='LPDDR3';30='LPDDR4';34='DDR5';35='LPDDR5'}
$kind='Computadora'
if($isLaptop){ $kind='Laptop' }
$battery=$null
if($bat.Count -gt 0){ $battery=$bat[0].EstimatedChargeRemaining }
$biosDate=$null
if($bios.ReleaseDate){ $biosDate=$bios.ReleaseDate.ToString('yyyy-MM-dd') }
$r=[ordered]@{
  v=1
  collectedAt=(Get-Date).ToString('s')
  host=$env:COMPUTERNAME
  manufacturer=$cs.Manufacturer
  model=$cs.Model
  serial=$bios.SerialNumber
  kind=$kind
  os=$os.Caption
  osVersion=$os.Version
  osBuild=$os.BuildNumber
  arch=$os.OSArchitecture
  cpu=@($cpus | ForEach-Object { [ordered]@{ name=("$($_.Name)").Trim(); cores=$_.NumberOfCores; threads=$_.NumberOfLogicalProcessors; mhz=$_.MaxClockSpeed } })
  ramGB=(Cap $cs.TotalPhysicalMemory)
  ram=@($mem | ForEach-Object { [ordered]@{ slot=$_.DeviceLocator; gb=(Cap $_.Capacity); mhz=$_.Speed; type=$ddr[[int]$_.SMBIOSMemoryType]; maker=("$($_.Manufacturer)").Trim(); part=("$($_.PartNumber)").Trim() } })
  gpus=@($gpus | ForEach-Object { [ordered]@{ name=$_.Name; driver=$_.DriverVersion; vramGB=(Cap $_.AdapterRAM) } })
  disks=@($disks | ForEach-Object { $d=$_; $p=$pds | Where-Object { "$($_.DeviceId)" -eq "$($d.Index)" } | Select-Object -First 1; [ordered]@{ model=$d.Model; gb=[math]::Round($d.Size/1e9); type=$p.MediaType; bus=$d.InterfaceType; serial=("$($d.SerialNumber)").Trim() } })
  board=[ordered]@{ maker=$bb.Manufacturer; product=$bb.Product; serial=$bb.SerialNumber }
  bios=[ordered]@{ version=$bios.SMBIOSBIOSVersion; date=$biosDate }
  net=@($nets | ForEach-Object { [ordered]@{ name=$_.Description; mac=$_.MACAddress; ip=($_.IPAddress | Select-Object -First 1) } })
  battery=$battery
}
$dir=[Environment]::GetFolderPath('Desktop')
$path=Join-Path $dir ('Equipo-' + $env:COMPUTERNAME + '.json')
$json=$r | ConvertTo-Json -Depth 6
[IO.File]::WriteAllText($path,$json,(New-Object System.Text.UTF8Encoding($false)))
Write-Host ''
Write-Host 'LISTO. Se creo este archivo en el Escritorio:'
Write-Host $path
Write-Host ''
Write-Host 'Abrelo desde la app: Tecnico > Leer equipos > Importar reporte.'
`;

// Contenedor .bat: ejecuta el PowerShell de abajo sin cambiar la política de scripts del equipo.
const BAT_HEAD = [
  '@echo off',
  'title Lector de equipos',
  `powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText('%~f0'); $m='#'+'PS'+'#'; $i=$s.IndexOf($m); iex $s.Substring($i+4)"`,
  'echo.',
  'pause',
  'exit /b',
  '#PS#',
].join('\r\n');

export function buildReaderBat(): string {
  return BAT_HEAD + '\r\n' + PS.replace(/\r?\n/g, '\r\n');
}

export function downloadReaderBat() {
  const blob = new Blob([buildReaderBat()], { type: 'application/octet-stream' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Leer-equipo.bat';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
