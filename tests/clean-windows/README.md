# Windows end-user release acceptance

Run these cases on Windows x64 with stock Edge as a standard user. Start each installation case from a separate, fresh guest snapshot or a freshly provisioned test PC. The CPU must expose AVX2, FMA and F16C. Keep all existing release packages and original drawings. Use only the fictional fixtures.

For **v1.1.1**, follow the [current acceptance checks](../../TESTING.md#local-addendum-summary-release-acceptance) and [Windows evidence requirements](../../scripts/windows-evidence.mjs). The Sandbox driver, probe and field checks below target **v1.1.0**. They check that version in code, so changing ZIP names alone will not validate a newer release.

## Automated Windows Sandbox cases for v1.1.0

On the host, obtain the expected archive checksums independently from the release lead. Verify the Windows ZIPs. Copy the unmodified Node executable from a verified candidate’s `Plan Review/runtime/node.exe` into a dedicated staging folder at `runtime/node.exe`. Compare that executable with the package record. This candidate uses SHA-256 `48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e`. Put the relevant ZIP, `SHA256SUMS.txt`, `run-edition.mjs`, `probe.mjs`, `field-check.mjs`, `mill-creek-original.pdf` and `mill-creek-addendum.pdf` in the staging root. Use copies of the approved files and record their hashes with the candidate commit.

Map the staging folder read-only to `C:\PlanReviewInput`. Map a separate, empty evidence folder read-write to `C:\PlanReviewResults`. Use a fresh Windows Sandbox for each case. Disable guest networking in the Sandbox configuration before boot for the **offline** and **existing** cases. Enable it for **online**. Windows Setup needs the small ZIP, while **offline** needs the Full Offline ZIP. **Existing** also needs a separate verified `Qwen3-1.7B-Q8_0.gguf` in the staging root.

Run the appropriate command in the guest or use it as the Sandbox logon command.

```batch
C:\PlanReviewInput\runtime\node.exe C:\PlanReviewInput\run-edition.mjs --mode offline
```

Replace `offline` with `online`, `skip` or `existing` for the other cases. **Online** opts into the download, then disables networking inside the disposable guest and tests an application restart and reinstall with the same model. **Offline** exercises the portable and installed launchers, including after moving the extraction. The driver invokes the release’s actual batch files with their documented installation choices. It uses stock Edge, bundled Node and stock Windows utilities. Keep the bundled executable off the system PATH.

Each invocation creates a dated evidence folder. Read `result.json` or `failure.json`, installer logs, each Edge field report and the scoped process observations. Adding `--resume` retries unfinished steps inside the same running guest with matching inputs. A new Sandbox starts a new case. Keep the before-boot networking evidence, interactive installer inspection, saved-project upgrade cases and manual source/export checks described below. Sampled TCP observations alone can miss short-lived or failed connections.

## Stage and verify

1. Obtain the candidate ZIPs and the expected SHA-256 values from the release lead. Copy them, `probe.mjs`, `field-check.mjs`, and the two `tests/fixtures/mill-creek-*.pdf` files into the QA directory on removable media. Copy that directory onto the guest. The offline case must be able to start without any network access. Record the candidate commit and the source of the expected checksums.
2. On the guest, create a writable evidence directory. In stock Windows PowerShell, set the variables below to the actual locations and the **independently supplied** checksum for the edition under test. Repeat these bindings after each snapshot restore. Open a new shell after a restart.

```powershell
$qa = 'C:\Review-QA'
$proof = Join-Path $qa 'results'
New-Item -ItemType Directory -Force -Path $proof | Out-Null
$zip = Join-Path $qa 'Plan-Review-v1.1.0-Windows-Setup-x64.zip'
# For the disconnected case use Plan-Review-v1.1.0-Full-Offline-Windows-x64.zip.
$hash = Read-Host 'Expected archive SHA-256 for this edition'
if ($hash -notmatch '^[0-9A-Fa-f]{64}$' -or (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $hash) {
  throw 'Candidate archive checksum mismatch'
}
$archiveFolder = Join-Path $qa 'Verified candidate'
if (-not (Test-Path -LiteralPath $archiveFolder)) {
  Expand-Archive -LiteralPath $zip -DestinationPath $archiveFolder
}
$app = Join-Path $archiveFolder 'Plan Review'
$node = Join-Path $app 'runtime\node.exe'
$probe = Join-Path $qa 'probe.mjs'
function Test-Edition([string]$phase, [string]$run, [int]$port = 48737) {
  & $node $probe $phase $zip $hash (Join-Path $proof "$run.json") $port
  if ($LASTEXITCODE -ne 0) { throw "Failed $phase. Preserve the result and console error." }
}
```

3. Record the Windows edition/build, CPU, RAM, browser version, unused disk space, snapshot identifier, and whether the guest adapter is connected. For a disconnected run, **disconnect every adapter in the VM console** before boot. For a physical PC, unplug Ethernet and disconnect Wi-Fi/cellular before boot. Keep evidence of that state through the end of the case.
4. Use a fresh extraction directory for each distinct ZIP. Retain the existing verified extraction across a restart. Use unique result names and copy your evidence out of the guest before restoring a snapshot. The probe runs with bundled Node and writes synthetic source IDs, elapsed time, package hash, Windows information and network address counts. It calls only the launcher's loopback address. If the launcher prints another port, use that port as the third argument to `Test-Edition` and record the exact origin for recovery checks.

## Record connection activity

Collect separate observations during skip, the explicit online download, restart/reinstall, disconnected inference and export. On an online case, start the observation before making the installer selection. On a disconnected case, record the VM console's adapter state as well as guest activity. Record UTC start/end times and the action underway.

1. Open Windows **Resource Monitor → Network**. In **Processes with Network Activity**, identify the application’s bundled `node.exe` by PID, checking its executable path in Task Manager against the verified extraction or installed version. Also watch the bundled `llama-completion.exe` while a summary runs. Use a separate Edge test profile for the viewer. In Edge DevTools **Network**, select **Preserve log** and record request origins and methods for the viewer. Keep headers, response bodies and session tokens out of the evidence.
2. Record the native process names/PIDs and observed destinations under **Network Activity** and **TCP Connections**. If a short-lived inference process never appears, record that observation and the source of its PID when available. If Resource Monitor is unavailable, run `netstat -ano -p tcp 1` in a separate guest terminal and use Ctrl+C to stop. Examine only the candidate process IDs and the matching test browser. Save a scoped table or screenshot. Record any visibility limitations. A sampled TCP table can miss short-lived connections and attempted traffic on a disconnected adapter.
3. Expect an external model transfer only following the explicit download choice. The drawing workflow should contact the local viewer origin, including its same-origin `POST /local-ai`. Record and investigate unexpected destinations. Report adapter isolation, process observations and browser-origin observations separately.

## Seed and recover a workspace

For each case below, save its own named project **before** advancing to its restart, reinstall or upgrade check. In the case's original browser profile, open Alder Court incoming A-101 (page 2), choose **Mark up** and draw a rectangle around the partition between Commons 102 and Storage 103. Capture the rectangle and sheet location. Close Mark up, choose **Projects**, enter the case name under **Project name**, and select **Save new project**. Confirm the save, take a screenshot and record the loopback origin, browser profile, sheet identity and incoming/original page counts.

To check recovery, stop the previous server, close its viewer tab, and open the specified launcher in the same profile and at the same origin. From **Projects → Recent projects** open the recorded name and inspect **Mark up** on incoming A-101. Compare the mark, source, location and page counts to the saved evidence. The demonstration drawings loading on startup alone cannot prove recovery.

## Windows Setup

1. **Skip case.** With the clean baseline online, run `Test-Edition setup-preflight setup-clean`. Open **Install.cmd** from the verified extraction. Choose **3 — Skip for now** (the Enter default). Start the installed viewer from `%LOCALAPPDATA%\PlanReview-Windows\Start-Plan-Review-Windows.cmd`. Run `Test-Edition skip setup-skipped`. The standard evidence report must work. Verify the model catalogue has no downloaded GGUF. Seed and recover **QA Skip**.
2. **Download case.** Restore the clean baseline, repeat preflight and open the recommended ZIP's **Install.cmd**. Choose **1 — Install local AI now**. Check the 1.83 GB choice, displayed staging and free space, and transfer progress showing a total of 1,834,426,016 bytes. Let one complete transfer finish. Launch the installed viewer. Run `Test-Edition online-managed setup-downloaded`. Seed **QA Download**, then run the drawing checks below. Verify that the single managed file under `%LOCALAPPDATA%\PlanReviewModels\models` has SHA-256 `061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a`. Record its filename, byte length, hash and last-write time.
3. **Restart and same-version reinstall.** In the download case, stop the viewer, disconnect the guest adapter and reboot. Use the installed launcher, run `Test-Edition offline-managed setup-restart` and recover **QA Download**. Stop the viewer and reinstall the **same verified ZIP**. Setup should report a verified local copy. Select **1 — Install local AI now**, relaunch offline and run `Test-Edition offline-managed setup-reinstall`. Recover **QA Download** again. Verify the same cached GGUF filename, bytes, hash and last-write time. Record any new transfer or missing project as a failure.
4. **Existing local file.** Restore the clean baseline, disconnect the adapter, and copy a verified GGUF to a separate test folder from removable media. Run `Test-Edition offline-preflight existing-clean`. Open Setup and choose **2 — Use an existing model file**. Supply that GGUF. Verify the source is intact, then launch and run `Test-Edition offline-managed existing-ready`. Seed and recover **QA Existing**. Exercise the drawing checks.

## Full Offline

1. Start a separate clean guest disconnected before boot. Stage and verify the **Full Offline** archive. Run `Test-Edition offline-preflight portable-clean` before launching it.
2. Open **Start.cmd** directly from the fully extracted directory. Run `Test-Edition offline-portable portable-ready`. Confirm local highlights and **Workspace settings → Local AI → Offline bundle** in Edge. Seed **QA Full Offline**. Complete the drawing checks and check that portable use created no second GGUF in the managed model directory.
3. Stop the viewer. Use **Install.cmd** from the Full Offline extraction and select **1 — Install local AI now**. Launch the installed viewer, confirm **Workspace settings → Local AI** shows **Managed model** and recover **QA Full Offline**. Stop the viewer and move the extracted **Plan Review** directory elsewhere inside the disposable guest. Reboot offline and use the installed launcher. Set `$node` to its installed bundled runtime, for example `$env:LOCALAPPDATA\PlanReview-Windows\versions\1.1.0-windows-x64\runtime\node.exe`, and keep `$zip` pointing at the original archive. Run `Test-Edition offline-managed offline-installed`. Recover **QA Full Offline** again and repeat the drawing checks. Record isolation evidence and confirm the source PDF hashes are intact.

## Drawing checks

With the viewer already running, launch the automated stock Edge workflow from the candidate's bundled Node. Use `--mode ready` when local AI is enabled, or `--mode skip` after declining setup. The input directory must contain both Mill Creek PDFs. For the default guest staging layout:

```powershell
& $node 'C:\PlanReviewInput\field-check.mjs' --mode ready --input 'C:\PlanReviewInput' --results 'C:\PlanReviewResults'
if ($LASTEXITCODE -ne 0) { throw 'Drawing workflow failed. Preserve the new field result directory.' }
```

Each run creates a separate `field-*` directory with JSON, CSV reports, exported PDFs and screenshots. The helper checks the five Alder Court and six Mill Creek source entries, A-101 navigation, rotated U-201, the actual local model response IDs when enabled, page requests and fixture integrity. The temporary Edge profile is isolated from the profile holding your saved QA workspaces. Use `--edge` for an installed Edge executable outside the default locations or `--port` for another launcher port. Inspect the generated screenshots and reopen the reports for the independent visual checks below.

- On Alder Court open **Compare → Summarize changes**. Check five incoming register entries. Open the A-101 citation and confirm incoming page 2 matches original page 5. Keep both C-101 copies on hold, E-201 as a possible addition and the scan on page 5 pending identification. Read the highlighted finding against the opened source. Check whether the UI identifies the evidence report or Qwen highlights for the chosen setup.
- Import Mill Creek original and addendum into their respective roles. Check all six incoming pages. Verify the M-301 change from 3′-4″ to 3′-8″, the U-201 revision warning, G-104's instruction “Do not relocate valve V-12,” the two E-330 entries and the unidentified page. Open both evidence roles for the rotated U-201 sheet. Export PDF and CSV, reopen the PDF in Edge's independent PDF viewer and read the CSV. Check literal source text, roles and page numbers. Keep screenshots and exports in the private evidence directory.

## Version upgrades

**Published v1.0.0 Standard to v1.1.0 Windows Setup.** Start a separate guest with the previous verified Standard ZIP and its documented Node runtime. Verify both archive hashes. From v1.0.0 Standard install to a new dedicated test folder using `.\Install.cmd --directory "C:\Review-QA\Upgrade install"`. Start its installed `Start-Plan-Review.cmd`, use Drawing controls to verify v1.0.0 and seed **QA Upgrade**. Record the old version folder, its file hashes and the `current` field in `plan-review-install.json`. Close the tab and stop the server.

Open a terminal in the verified **v1.1.0 Windows Setup** extraction. Run `.\Install.cmd --directory "C:\Review-QA\Upgrade install"` and choose **3 — Skip for now**. At that same installation root confirm `current` is now `1.1.0-windows-x64`. Launch **Start-Plan-Review-Windows.cmd** from the root, verify v1.1.0 and recover **QA Upgrade**. Compare the drawing checks and reopen an exported marked-up PDF in Edge. Compare hashes in the retained `versions\1.0.0` folder. Stop the new server and confirm the old version’s own `versions\1.0.0\Start.cmd` can still launch. Use a fresh browser profile for that last check to protect the upgraded project.

**Model reuse across two distinct application versions.** v1.0.0 Standard shipped without a model. To test an upgrade between two AI-enabled versions, use two separately versioned, verified Windows Setup packages with the same pinned GGUF SHA-256. Record both actual UI versions and package hashes. Distinguish a versioned internal QA fixture from a published predecessor in the record. If there is only one AI-enabled package, mark this specific upgrade case untested.

Install the earlier AI build into a dedicated root. Use **1 — Install local AI now**, seed **QA Model Upgrade**, and record the managed GGUF filename, size, SHA-256 and last-write time. Stop the viewer, disconnect the guest and install the second package to that same root. Select **1** to reuse the verified local copy. Launch the new installed version, confirm the version pointer advanced, recover **QA Model Upgrade** and run grounded inference. For a v1.1.0 destination run `Test-Edition offline-managed model-upgrade`; for a later release use its corresponding version-aware probe. Require the same single managed model, unchanged file data, evidence of offline operation and preserved older version files. Keep this evidence separate from the same-ZIP reinstall case.

Record each result as pass, fail, or untested with its supporting file. The release lead must be able to match both archive hashes, actual clean-machine setup, disconnected-network evidence, real inference results and human checks. The optional `host-rehearsal` phase can check the tools on a developer machine; a passing rehearsal does not establish a clean installation or disconnected operation.

## Real-console driver smoke test

From the repository root, build the driver and run its smoke test in Windows PowerShell with Node on PATH.

```powershell
.\tests\clean-windows\build-native-console.ps1
.\tests\clean-windows\test-native-console.ps1
```

The build writes the executable to the ignored `.verify/release-v1.1.1/native-console/native-console.exe` under the repository root. The smoke test uses a real Windows console for the installer prompt and checks reuse and skip selections, child exit codes, and timeout cleanup of the owned process tree while preserving an unrelated process.

The driver accepts the following arguments.

```text
native-console.exe <Install.cmd> <installation-directory> <skip|reuse> <UTF8-transcript-file>
```

The smoke test uses a mock installer. Clean-guest release acceptance and the evidence described above remain separate checks. No executable needs to be committed.
