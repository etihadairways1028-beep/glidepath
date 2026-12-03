# Building the Glidepath Copilot panel (once, on your PC)

The panel inside MSFS has to be compiled by Microsoft's own packager, which only runs on a PC with
the simulator installed. It takes a few minutes, once. After that the panel never needs rebuilding:
everything it shows comes from the Glidepath Bridge, which updates itself.

1. **Install the free MSFS SDK.** In the sim: Options → General Options → Developers → turn on
   **Developer Mode**. In the Developer Mode bar at the top choose **Help → SDK Installer**, download
   and run it. (MSFS 2024: the same, or get the 2024 SDK from the same menu.) Close the sim.
2. **Build.** Double-click `build.bat` in this folder. When it says Done there are two things:
   - `Packages\glidepath-copilot`: the package.
   - `glidepath-copilot.zip`: the same, zipped for flightsim.to.
3. **Try it.** Copy `Packages\glidepath-copilot` into your Community folder (MSFS: Options → General →
   Developers → or search "Community folder location"). Start the Bridge, start MSFS, load a flight
   and look for the Glidepath icon in the top toolbar. Click it.
   - "Looking for the Glidepath Bridge": the Bridge isn't running. Start it; the panel connects by itself.
   - Type "flaps two" or press **Landing lts**: the copilot does it and says so.
   - Signed in on the PC (localhost:4810)? Ask "when do we start down?" and open Copilot on your iPad:
     the same conversation is there.
4. **Publish.** Upload `glidepath-copilot.zip` to flightsim.to as a new file. Copy the text from
   `FLIGHTSIM-TO.md` into the description. Category: Tools / Utilities. Works with MSFS 2020 and 2024.

If anything goes wrong at step 2 or 3, send me what the window says (or a screenshot) and I'll fix it.
