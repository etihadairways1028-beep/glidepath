/**
 * "What's new" — shown once, the first time a new version of the app opens.
 * New users (nothing stored yet) don't see it; they get the welcome instead.
 * Keep APP_VERSION in step with the version in Settings and the site (release checklist).
 */
import { useEffect, useState } from "react";
import { Icon } from "./ui";

export const APP_VERSION = "1.24.0";
/** What people call this release. The number above is the build that updates follow. */
export const LAUNCH_NAME = "1.0";
export const versionLabel = (v: string) => (v === "1.7.0" ? `${LAUNCH_NAME} · launch` : v);
const KEY = "glidepath.seenVersion";

export type WnIcon = "map" | "flight" | "remote" | "book" | "gear" | "spark" | "download" | "search" | "tower" | "cloud" | "layers" | "target" | "headset";
export interface WnItem { v: string; ic: WnIcon; t: string; d: string }
export const WHATS_NEW: WnItem[] = [
  { v: "1.24.0", ic: "spark", t: "Every tap counts", d: "On iPad, buttons often needed pressing several times. Pressing a button used to shrink it under your finger and a release animation could even shift it away, so a tap near the edge landed beside it, and menu labels popping up on \"hover\" made Safari swallow the first tap. Buttons now stay put under your finger and light up instead, so one tap is enough. Glidepath is also much lighter on laptops and PCs: the heavy glass lens now stays on the floating bars, and nothing in the background animates forever." },
  { v: "1.23.1", ic: "spark", t: "Smooth on iPad, for real this time", d: "Glidepath was doing far too much work in the background on iPad: the sky behind every screen kept animating, every live number ran its own animation non-stop, live updates redrew the whole app instead of just the live parts, and maps redrew at full speed and full resolution. All of that is fixed, so scrolling, taps and screen changes stay smooth while you fly." },
  { v: "1.23.0", ic: "flight", t: "Your MCDU fills in your flight plan", d: "With Glidepath Bridge 3.2, the runways, SID, STAR, approach and transitions you put in your aircraft's MCDU go straight into Glidepath: the map, charts and Flight Setup show the same procedures as the aircraft. Works with the Fenix A320, the FlyByWire A32NX (with SimBridge running) and the PMDG 737 and 777 (switch it on once in Glidepath Bridge, under Add-ons). Glidepath only reads the MCDU; it never changes anything in the aircraft." },
  { v: "1.22.1", ic: "spark", t: "Much smoother on iPad", d: "Screens open straight away: maps now load a moment after the screen appears and close in the background, cards on iPad skip a costly background blur that looked the same, and the whole app no longer redraws every few seconds when your PC reports in." },
  { v: "1.22.0", ic: "headset", t: "Pick every procedure, and smoother screens", d: "SIDs, STARs, approaches and their transitions now come straight from Microsoft Flight Simulator through Glidepath Bridge 3.1, listed by runway: tap to choose, no typing. The procedure and taxi charts work again while you fly. Switching screens is quicker and smoother, especially on iPad. And the copilot has its own page in Glidepath Bridge on your PC: set a joystick or yoke button for push-to-talk, choose his voice, and turn callouts on or off." },
  { v: "1.21.1", ic: "spark", t: "A proper Bridge app on your PC", d: "Glidepath Bridge 2.1 runs like a normal Windows app: no black console window, and opening it again brings its window back. After setup it has Overview with your live altitude, speeds, heading and wind, plus Devices (which iPad or phone is connected, and how), Network, Add-ons, Activity and Settings with updates." },
  { v: "1.21.0", ic: "tower", t: "Sign in once. No more codes", d: "Glidepath now finds your PC through your account. Sign in here and in the new Glidepath Bridge on your PC with the same account, and it connects by itself, on the same Wi-Fi or anywhere else. The codes and PC lists are gone; Home shows each step until you're connected. On iPad, the Command Centre now uses two columns in portrait and a compact labelled rail in landscape." },
  { v: "1.20.1", ic: "spark", t: "Fixes and polish", d: "Altitude, speed and distance on the flight card read on one line again instead of stacking letter by letter. In the light theme the active map buttons show their icons, the rank on Career is easier to read, and the note that appears when the map can't load no longer covers the radar controls." },
  { v: "1.20.0", ic: "spark", t: "A Command Centre that follows your flight", d: "The Command Centre now rearranges itself as you fly: the briefing and the weather where you are at the gate, checklists on departure, a new Arrival page in cruise and descent (runway, landing time, fuel on landing, the weather where you're going), and your landing grade when you're down. The live map has a calmer Focus mode that brings extras in only when they matter. The moon button now steps through night dim (a darker screen, no red) and the red night cockpit. And there are optional sounds: soft taps and chimes at top of descent and touchdown, in Settings." },
  { v: "1.19.1", ic: "flight", t: "A real 3D aircraft on the map", d: "In 3D view your aircraft is now a smooth airliner instead of a stack of blocks: a round fuselage and nose, swept wings with sharklets, engines, tailplanes and a blue fin, lit like daylight. It banks in turns and pitches as you climb and descend, from the sim's own attitude. It only downloads when you switch to 3D." },
  { v: "1.19.0", ic: "spark", t: "The Command Centre", d: "A new Glidepath look and, on a computer or iPad, the whole flight on one screen: your live flight, progress and fuel on the left with the weather where you're going and your recent flights; the live map in the middle in 2D or 3D with speed, heading and wind; and your EFB on the right with the SimBrief briefing, loadsheet and checklists. The menu is back down the left side on bigger screens. Your old looks are still in Settings, under Look." },
  { v: "1.18.0", ic: "tower", t: "You're not flying alone", d: "The map now shows who's out there with you, live from VATSIM, IVAO and SayIntentions: how many pilots and controllers are online, the controller covering your airspace and their frequency, who else is at your departure airport or heading to your destination, and the aircraft flying near you. Tap one to see it on the map. Busy airports glow, with the number of flights in and out, and zooming in shows each aircraft's altitude under its callsign." },
  { v: "1.17.1", ic: "map", t: "A faster, calmer map", d: "The panels over the live map no longer blur the moving map behind them, which was a big part of what made the map page heavy on iPad. Online ATC sectors are fainter so your route stands out. The day map is now a pale-blue chart to match the night one. On 3x phone screens the map draws at 2x, about half the work with no visible difference." },
  { v: "1.17.0", ic: "map", t: "A new live map", d: "The live map is deep blue at night, like a nav display, so your magenta route and the traffic stand out. The flight panel shows altitude, speed, vertical speed and heading as avionics readouts, with a bar for how far along the route you are. The tools sit in one rail on the right. When a new plan loads you see the whole route, then the map goes back to following you by itself; if you move the map, a Re-centre button brings you back. Fixed: the map could stop following your aircraft and stay zoomed in on the airport." },
  { v: "1.16.2", ic: "spark", t: "Polish everywhere", d: "Altitude, speed, distance and fuel now roll into place like the drum counters on an instrument. Cards stay a clean navy over the sunset instead of turning brown, notes are slim instead of heavy orange bars, card titles get an amber marker, buttons press in when you tap them, and keyboard focus shows a cyan ring." },
  { v: "1.16.1", ic: "flight", t: "Your flight profile in 3D", d: "The climb, cruise and descent on the flight card is now a 3D ribbon over the ground, with an altitude scale and distance marks. The part you've flown glows green, and your aircraft casts a shadow so you can see its height at a glance." },
  { v: "1.16.0", ic: "spark", t: "A new look: Flight deck", d: "Glidepath has a new default look: a dusk sky behind clear glass, and your numbers in B612, the typeface designed for Airbus cockpit displays, with live values in green and labels in amber. The sky no longer moves behind the glass, so scrolling is smoother. The jets that flew over the background are gone. Your old look is still in Settings, under Look." },
  { v: "1.15.0", ic: "map", t: "Vertical profile under the map", d: "Tap the chart button on the map for a side view of your flight: the planned climb, cruise and descent, the altitude you actually flew, the ground along the route, waypoints, T/C and T/D, and your aircraft. It tells you how far you are above or below the plan, the distance and time to T/C or T/D, and your clearance over the terrain in the next 30 nm. Whole route or just what's ahead." },
  { v: "1.15.0", ic: "tower", t: "Taxi out to your runway", d: "The taxi chart now routes you out as well as in: pick a runway (or tap Taxi to RWY for the one in your plan) and a green line shows the way along the sim's taxiways to the entry at the threshold, with the taxiways to follow. The route you pick also shows on the live map, following you as you taxi." },
  { v: "1.15.0", ic: "flight", t: "Better replays", d: "The replay timeline shows your whole flight's altitude with take-off and landing marked. In 3D, choose the camera: behind, side, front or orbit, and the camera frames the aircraft at its real height above the ground." },
  { v: "1.14.5", ic: "spark", t: "Smoother and quicker", d: "Glidepath starts with a third of the download it used to, and the screens you open less often arrive in the background. The map only redraws when something would visibly move, the airshow draws its smoke and contrails with far less work, and nothing keeps running when you aren't looking at it. Same look, less lag." },
  { v: "1.14.4", ic: "map", t: "Choose SIDs, STARs and approaches on the map", d: "Open a SID, STAR or approach list in your flight plan and every option is drawn on the map, one line per transition with its name, like a chart app. Point at one in the list and it lights up with its waypoints and altitudes while the rest turn grey. A SID or STAR you pick that isn't in your SimBrief plan is now drawn too. Buttons in the app also grow a little when you point at them instead of a lot." },
  { v: "1.14.3", ic: "map", t: "A clearer map and easier reading", d: "Flight messages no longer cover the flight card, the route panel or page titles: they sit at the top centre on big screens and above the tab bar on phones. The map's buttons and the next-fix chip are easy to see, parked aircraft no longer pile up at big airports until you zoom in, and the phone map's legend stays clear of the Glidepath button. Blue text reads better on the light glass, the phone tab bar stops running words together, and Airports shows the hubs to start from and the ones you've opened lately." },
  { v: "1.14.2", ic: "map", t: "Pick SIDs and STARs without the sim", d: "With the sim closed you can still choose: your SimBrief plan's SID and STAR are offered straight away, or type any procedure or approach from your chart. The map now follows your pick: change or remove the SID or STAR and the plan's line goes with it. The full lists, drawn on the map, still come from the sim through your Bridge and stay after that." },
  { v: "1.14.0", ic: "headset", t: "Your copilot has hands", d: "Say or type \"flaps two\", \"gear up\", \"parking brake set\", \"landing lights on\", \"heading two seven zero\": he does it and tells you when it's done. In a checklist say \"you do it\". He now calls V1 and rotate from your Performance numbers, and \"Like a real FO\" (Copilot → settings) has him raise the gear on positive rate and handle the lights at 10,000 ft and after landing. Needs Bridge 1.9.0." },
  { v: "1.14.0", ic: "spark", t: "One conversation, everywhere", d: "Signed in, your Copilot chat is the same on your iPad, phone and PC, and in the new Glidepath Copilot panel inside MSFS." },
  { v: "1.13.1", ic: "remote", t: "Live screen, straight from the Bridge", d: "Remote now shows the simulator window live with nothing else open on the PC: the Bridge captures the MSFS window itself and sends it to your iPad, on the same Wi-Fi or from anywhere, only while the Bridge is running. Just the sim window, never your desktop. Needs Bridge 1.8.3." },
  { v: "1.13.0", ic: "remote", t: "Second seat", d: "Invite a friend to fly with you as First Officer from their own phone or tablet, from anywhere, with no account. They see the flight live and work the autopilot, lights, gear, flaps and parking brake; you keep the engines, pause, camera, plan and settings. Remote → Second seat. Needs Bridge 1.8.2." },
  { v: "1.13.0", ic: "flight", t: "Passenger seat", d: "Send friends a passenger seat link: your flight as an airline seatback screen with a moving map, time to destination and real cabin announcements (chime and voice) from boarding to the gate. Home → Follow my flight → Passenger seat link." },
  { v: "1.12.1", ic: "flight", t: "A proper welcome", d: "The first time you open Glidepath you can try the demo flight with a checklist of things to try, or set up in a few steps: account, profile, connecting to your PC once, the Home Screen, notifications and a tour of the tabs. More → Settings → Run setup again any time." },
  { v: "1.12.1", ic: "spark", t: "Your flight on the lock screen", d: "With notifications on, one notification shows where your flight is (phase, level, speed, miles to go, landing time and top of descent) and updates itself quietly during the flight, so you can check without opening Glidepath. Settings → Notifications to switch it off. Needs Bridge 1.8.1." },
  { v: "1.12.0", ic: "tower", t: "Scratchpad and chronometer", d: "More → Scratchpad: copy your clearance (C R A F T) and the ATIS, typed or with the Pencil, and Glidepath checks the frequency you wrote is tuned in the sim. Pilot tools has a chronometer for holds and timed approaches, and a flight timer from take-off." },
  { v: "1.12.0", ic: "map", t: "Crew chat and virtual airlines", d: "Crews now have a chat, and an owner can run the crew as an airline: a three-letter code, a hub, a route network, and ranks from Cadet to Chief Pilot for flights flown on it." },
  { v: "1.12.0", ic: "spark", t: "Your year in review, Google Earth and night cockpit", d: "More → Year in review shows your year of flying and makes a picture to share. Any flight with a track exports to Google Earth (.KML) or .GPX from the Logbook. And the moon button at the top turns the screen red and dim for flying with the lights off." },
  { v: "1.11.0", ic: "map", t: "Crews: fly with friends", d: "Make a crew in More → Crews and send your friends its code. While you fly, you see each other on the Live map in gold. Every week your crew gets one route to fly, ranked by landing, and a shared logbook of everyone's flights." },
  { v: "1.11.0", ic: "tower", t: "Taxi route to your gate", d: "In the airport diagram, pick your gate and a green line shows the way along the sim's own taxiways, with the taxiways to follow (\"Taxi via A C D\"). A suggestion only: ATC's route always wins." },
  { v: "1.11.0", ic: "headset", t: "The First Officer calls the approach", d: "With the First Officer on, you hear \"one thousand, stable\", \"minimums\" and glidepath warnings on any screen, and it reads out top of descent. Plus optional cabin chimes, and Briefing → Send to MSFS saves your SimBrief plan as a .PLN file the world map can load (needs Bridge 1.8.0)." },
  { v: "1.10.0", ic: "headset", t: "Talking First Officer", d: "Turn it on in Copilot, then tap the microphone and talk. Say \"before start checklist\" and it reads each item while you answer \"set\" or \"checked\", and it checks the sim agrees: answer \"set\" with the parking brake off and it tells you. Ask \"when do we start down?\", \"fuel check\" or \"how was my landing?\", and it calls eighty knots, positive rate and seventy knots on the runway." },
  { v: "1.9.1", ic: "spark", t: "Write on your charts", d: "Open an official chart and tap Write on chart: circle your taxi route, highlight the minimums, note the frequencies, with Apple Pencil, a mouse or your finger. Notes are kept per chart." },
  { v: "1.9.1", ic: "spark", t: "Windy in Weather", d: "Winds, rain, clouds, storms and gusts along your route from Windy, from the surface up to FL390, in knots." },
  { v: "1.9.0", ic: "spark", t: "Briefing: your OFP, with Apple Pencil", d: "Open Briefing for your full SimBrief OFP inside Glidepath, and write on it with Apple Pencil, a mouse or your finger: pen, highlighter and eraser. Your notes are kept per flight, and the OFP opens even with no internet." },
  { v: "1.9.0", ic: "spark", t: "Loadsheet", d: "An airline-style final loadsheet from your SimBrief weights: passengers, payload, zero fuel, take-off and landing weights, and the full fuel breakdown." },
  { v: "1.9.0", ic: "spark", t: "Real fuel receipts", d: "Load fuel in the sim however you like (GSX, your aircraft's EFB or the fuel menu) and Glidepath writes a receipt with exactly what went in, measured from your aircraft's fuel gauges, against your planned block fuel." },
  { v: "1.8.3", ic: "remote", t: "Connecting by address stays on the website", d: "Typing your PC's address in Settings on the website version now connects through your PC's secure address instead of sending you to the copy on your PC, which only opens while the Bridge runs. Settings › About also shows which copy you're using." },
  { v: "1.8.2", ic: "spark", t: "A liquid glass cursor", d: "On a computer, a drop of glass follows your mouse, trailing little droplets and bending whatever is behind it. Over anything you can click it swells and wobbles. Your normal cursor stays as it is." },
  { v: "1.8.1", ic: "remote", t: "Opens even when your PC is off", d: "If you opened Glidepath from your PC's address, it now offers a one-tap switch to the website version, already connected to your PC. That one always opens, even with the Bridge closed, and keeps your logbook." },
  { v: "1.8.1", ic: "spark", t: "Glass that follows your cursor", d: "On a computer, light flows across buttons and cards as your mouse moves, tiles tilt toward it, buttons lean in like a magnet, and every button and card bends what's behind it." },
  { v: "1.8.0", ic: "spark", t: "Liquid glass", d: "Panels, bars and buttons are now clear glass you can see the sky and map through, with a thick edge that catches the light. The tab highlight flows between tabs like a drop of water, and on Chrome and Edge the bars bend what's behind them like a real lens." },
  { v: "1.8.0", ic: "spark", t: "Pressing feels liquid", d: "Every button squashes like jelly when you press it, a ring of glass ripples out from your finger, little droplets splash off, and light runs across it as it springs back. With Reduce motion on, it's just a gentle press." },
  { v: "1.8.0", ic: "gear", t: "Your profile picture", d: "In Account, upload a photo or pick a ready-made aviation picture. It shows at the top of the app instead of the plain icon, and it stays on this device." },
  { v: "1.7.2", ic: "spark", t: "A calmer landing summary", d: "When you touch down, your grade now sits in a ring that fills to your score, with your rate, g-force and score out of 100 side by side. No more confetti." },
  { v: "1.7.1", ic: "spark", t: "Stream overlay", d: "Show your live flight on stream. In Settings › Stream overlay, copy a link and add it in OBS (or any streaming app) as a Browser source on your sim PC: your callsign, route, progress, altitude, speed and time to the gate along the bottom, on a transparent background. It shows nothing when you're not flying." },
  { v: "1.7.1", ic: "book", t: "Your pilot card", d: "In the Logbook, tap Pilot card for one picture of all your flying: every route on a map, your flights, hours and distance, your landing grades and the airports you visit most. Made from your own completed flights, ready to share or save." },
  { v: "1.7.0", ic: "spark", t: "Glidepath 1.0 is here", d: "The launch: a new look in day and night, your flight up front on Home, the EFB with SimBrief loading new flights by itself, airports in full detail with your sim's own stands and taxiways, 3D buildings, and every screen one tap away from More." },
  { v: "1.7.0", ic: "flight", t: "Updates you can watch", d: "Updating the Bridge now shows each real step as it happens: the download with its progress, the check that it's exactly the published file, the install, and the restart, with a plane riding the progress bar from the old version to the new." },
  { v: "1.6.1", ic: "map", t: "Your sim's airport on the live map", d: "At the airport you're at, the map now draws the sim's own layout over it, the same data as the Taxi chart: every parking stand with its number, outline and yellow lead-in line, every taxi path with its name on a yellow sign, and the hold-short points (orange where it's an ILS hold). It needs the Bridge and the sim running once at that airport; after that it's kept on your device." },
  { v: "1.6.1", ic: "layers", t: "Airports in full detail, at true size", d: "Runways and taxiways are drawn at their real width, so they line up with the buildings and aircraft. Runways have white edge lines, touchdown marks and a dashed centreline; taxiways have their yellow centreline and edge lines; gate numbers show where the map has them. Tall buildings show their height (for example 45 m) when you're close, and a low sun shades their walls so you can tell how big they are." },
  { v: "1.6.1", ic: "map", t: "Buildings stand up when you zoom in", d: "Zoom right in on the map (about 50 m on the scale or closer) and it tilts by itself so the real buildings rise in 3D, coloured like the real thing: low houses in warm stone, taller blocks in cool glass. Zoom out and it lies flat again." },
  { v: "1.6.1", ic: "layers", t: "Every screen one tap away", d: "Tap More: every other screen opens as app icons right over the page you're on. Tap one and you're there; tap outside to close." },
  { v: "1.6.1", ic: "spark", t: "Connect once, stay on the newest app", d: "The Bridge now keeps its own copy of the app exactly the same as the website's: it checks every few hours, downloads only what changed and checks every file. So opening Glidepath from your PC's address always gives the newest version, and your device stays on that page, already paired, instead of jumping to another one." },
  { v: "1.6.0", ic: "spark", t: "A new look, day and night", d: "Glidepath has been redesigned: bolder type, clearer liquid glass with a light rim, pill buttons and a floating menu. Light mode is now a real daytime sky and dark mode a night sky. Every screen and button is where it was. And there's a new icon." },
  { v: "1.6.0", ic: "spark", t: "EFB: your tools as apps", d: "Cockpit tools is now the EFB: SimBrief, Navigraph, Charts, Performance, Checklists, Weather and your add-ons' EFBs as app icons. Press Generate on SimBrief and the flight appears in Glidepath by itself within a minute (on the ground)." },
  { v: "1.6.0", ic: "flight", t: "Your flight up front", d: "Home opens with your altitude in big numbers, a live 3D view of your aircraft and the flight card as a boarding pass. A floating bar at the bottom takes you everywhere, and More has every other screen." },
  { v: "1.6.0", ic: "layers", t: "Airports come alive in 3D", d: "In the 3D view, aircraft on the ground (the sim's traffic and online pilots) stand in 3D at their real spots, and taxiway letters sit on yellow sign boards like the real ones." },
  { v: "1.6.0", ic: "map", t: "A 3D map with your aircraft in 3D", d: "Tap 3D on the map: your aircraft is now a 3D airliner with its shadow on the ground, real buildings from OpenStreetMap rise from a lower zoom, and airports show their aprons, runways with centrelines and names, and taxiways with yellow centrelines and their letters." },
  { v: "1.5.0", ic: "spark", t: "Weekly missions", d: "Three new missions every Monday: one to fly more, one to fly better and one to go somewhere new. They're on Home, measured from your logbook, and tick off on the touchdown card the moment you complete one." },
  { v: "1.5.0", ic: "flight", t: "Your flying streak", d: "Fly at least once a week to keep your streak going. Home shows your streak, the days left and how close your next rank is; Career shows your last 12 weeks, your best streak and every mission you've done." },
  { v: "1.4.5", ic: "flight", t: "Home, simplified", d: "Home showed your times three times, two profiles and two maps. Now one flight card has it all: where you are, the full profile, every milestone from out to in, block and flight time, and Unload. Less on screen, and about half the work for your iPad." },
  { v: "1.4.4", ic: "flight", t: "One flight card", d: "The Flight screen no longer shows two profiles. The live card now holds the full climb, cruise and descent profile with your aircraft on it, and the plan below keeps its runways, SID, STAR, figures, route and waypoints." },
  { v: "1.4.3", ic: "layers", t: "A chart library for every airport", d: "Charts now lists every chart for the airport in one place: the airport diagram, every STAR, approach and SID, grouped and searchable, with your flight's own procedures pinned at the top. Pinch or double-tap any chart to zoom, and step through them with the arrows." },
  { v: "1.4.3", ic: "spark", t: "Lighter liquid glass", d: "Glass panels now have a light rim that catches at the top, and they blur once instead of stacking blurs inside blurs. Cards below the fold aren't drawn until you scroll to them, so long screens scroll smoother." },
  { v: "1.4.2", ic: "layers", t: "Approach charts: minimums and the final descent", d: "Every approach chart now shows TCH and the missed approach altitude, and a table of your altitude at each mile to the threshold on the glidepath. Type your baro DA or MDA from your official chart once: it's drawn on the profile, with your height above the threshold, and kept for that approach." },
  { v: "1.4.2", ic: "map", t: "Airport diagrams, properly", d: "Taxi charts now show the airport's elevation, variation and ATIS, ground and tower frequencies, each runway's magnetic heading, length and width, threshold markings, a scale and north arrow. Taxiway names never overlap. Tap Full screen for the whole display." },
  { v: "1.4.1", ic: "search", t: "Charts for any airport, including the biggest hubs", d: "Search any airport by code, name or city. Big hubs no longer time out while the sim sends thousands of taxiways, and airports you've opened before load instantly. Zoom in and more taxiway names appear." },
  { v: "1.4.1", ic: "spark", t: "Smoother everywhere", d: "The background no longer moves behind the glass panels, which made iPads stutter. Charts redraw only your aircraft with each update, and panning a big airport stays fluid." },
  { v: "1.4.0", ic: "map", t: "Taxi charts for every airport in MSFS", d: "Charts › Taxi chart draws any airport from your simulator's own scenery: runways and their numbers, every taxiway with its name, hold-short bars, gates and stands, with your aircraft moving on it. Day and night, pinch to zoom." },
  { v: "1.4.0", ic: "layers", t: "Procedure charts", d: "Charts › Procedure charts draws any approach, STAR or SID from the sim's navigation data in printed-chart style: title block, fix symbols, altitude and speed restrictions, course and distance on every leg, holds, the missed approach and the approach profile. Tap Chart next to any procedure in your flight setup." },
  { v: "1.3.3", ic: "target", t: "Real holding patterns", d: "Holds now come from the sim's own navdata: the published inbound course (magnetic, like your chart), turn direction, leg length in nm or minutes, and speed and altitude limits. Your chosen approach's holds draw by themselves. Anywhere else, type the hold from your chart or ATC." },
  { v: "1.3.3", ic: "book", t: "Unload a flight any time", d: "On Home, Unload flight saves it to your logbook with the hours so far, landed or not, after asking you first. If your PC isn't reachable, it's sent the moment it is." },
  { v: "1.3.3", ic: "map", t: "Procedures stay after the sim closes", d: "Once your PC has read an airport's SIDs, STARs and approaches from the sim, the Bridge and this device keep them, so you can plan and pick your approach with the sim closed. If they can't load, you'll see why and a Try again button." },
  { v: "1.3.2", ic: "remote", t: "Pair once, then just open the app", d: "Add Glidepath to your iPad's Home Screen after pairing and it opens already connected every time, on the page you left, with no code. Your PC also remembers your SimBrief name, so every device loads your flight by itself." },
  { v: "1.3.2", ic: "map", t: "The whole approach, to the runway", d: "Pick an approach and the map draws it from the end of your STAR through every fix and altitude to the runway. While choosing, every approach shows with its name in a box, like a chart app. Paths come from the sim's own navdata." },
  { v: "1.3.2", ic: "spark", t: "ATIS and weather on the airport cards", d: "See the information letter (Information Golf) from VATSIM or IVAO when ATIS is online, tap for the full text, plus wind, visibility, cloud, temperature and QNH at a glance." },
  { v: "1.3.2", ic: "layers", t: "A smoother flight profile", d: "Climb, cruise and descent drawn as curves, coloured by phase, with clear TOC, TOD and cruise level labels." },
  { v: "1.3.1", ic: "target", t: "Pick your SID, STAR and approach like a chart app", d: "Open the flight plan on the map: a route bar, Origin and Destination cards with runway wind, and lists of departures, arrivals and approaches by runway with transitions. Point at a runway to see its final approach course on the map; Glidepath warns you when a procedure doesn't fit the runway." },
  { v: "1.3.1", ic: "book", t: "Logbook cards", d: "Your totals at the top, and each flight as a card: callsign, route, block time, landing rate, aircraft, registration and simulator." },
  { v: "1.3.0", ic: "spark", t: "A new look for every page", d: "Every button, switch, field, card and list was rebuilt as one design: calmer glass, a single blue accent, clearer text and the same controls everywhere, in dark and light." },
  { v: "1.3.0", ic: "map", t: "A real navlog", d: "The flight plan is grouped into Departure, En route and Arrival with your SID and STAR, top of climb and descent between the waypoints, the next waypoint highlighted with a progress bar, ticks on passed ones and live ETAs." },
  { v: "1.2.0", ic: "book", t: "Every flight reaches your logbook", d: "Home shows what's being logged, with block and flight time as you go. After landing, press Finish flight to save it. If you close the sim after landing, or leave it at the gate, it's still saved as a finished flight with its times." },
  { v: "1.2.0", ic: "spark", t: "A much faster logbook", d: "It opens instantly with the copy saved on this device, then refreshes from your PC with a list that's many times smaller than before." },
  { v: "1.1.9", ic: "spark", t: "Smoother everywhere", d: "Screens cross-fade into each other instead of jumping, cards arrive in a gentle cascade, panels glide in, and buttons ease instead of snapping." },
  { v: "1.1.8", ic: "map", t: "SimBrief waypoints fixed", d: "Newer SimBrief plans store the route differently, and Glidepath read them as having no waypoints, SID or STAR. Every waypoint from your latest SimBrief plan now comes through." },
  { v: "1.1.8", ic: "spark", t: "Direct-to can't empty your plan", d: "Before and after a flight you always see the full plan, it starts fresh after landing, and it never drops more than half the route or your TOC and TOD." },
  { v: "1.1.8", ic: "flight", t: "A calmer route card", d: "The climb and descent profile is now a compact, flat strip, easier to read at a glance." },
  { v: "1.1.7", ic: "map", t: "Your full route, even with Fenix and PMDG", d: "When the route is only in the aircraft's MCDU, the sim just knows \"direct to the destination\". Glidepath now spots that, fetches your SimBrief plan for the same flight by itself, and explains what to do if it can't." },
  { v: "1.1.7", ic: "flight", t: "Climb, cruise and descent at a glance", d: "Your route card shows the vertical profile with top of climb and top of descent, how far away they are, and where you are now." },
  { v: "1.1.7", ic: "headset", t: "A hands-free copilot", d: "Ask out loud with the mic button, have answers read back, and see phase, what's next, fuel at arrival and arrival time at the top." },
  { v: "1.1.7", ic: "target", t: "Minimums and crab angle", d: "Set your minimums for an \"approaching minimums\" and \"minimums\" call and countdown. The landing helper also shows the crab angle the wind needs." },
  { v: "1.1.7", ic: "remote", t: "A better remote and cockpit tools", d: "See your actual speed, heading, altitude and V/S next to what's set, drag a value like a knob, and read the active modes at a glance. Open several add-on screens as tabs, two side by side." },
  { v: "1.1.7", ic: "book", t: "Logbook without the PC", d: "If Glidepath can't reach your PC, the logbook shows your last saved flights and says why, instead of \"Failed to fetch\"." },
  { v: "1.1.6", ic: "target", t: "A simpler landing helper", d: "One target: the centre is the perfect path, the dot is you. A big plain instruction with arrows (\"Ease right\", \"Descend a bit more\"), a descent-rate gauge, and distance, height and wind. The ILS view is one tap away." },
  { v: "1.1.6", ic: "map", t: "Your flight plan on the live map", d: "A new Flight plan button on the map shows the whole route, with runways, SID, STAR and every waypoint to tap. A newly loaded plan is shown in full straight away." },
  { v: "1.1.6", ic: "spark", t: "New plan after a finished flight", d: "A SimBrief plan you load after landing now shows everywhere at once, instead of waiting for the next flight to start. Your SimBrief plan also beats a thinner plan from the sim." },
  { v: "1.1.5", ic: "target", t: "Approach guide for low visibility", d: "A synthetic ILS for any runway, RNAV approaches included: glidepath and centreline diamonds, a side and top view, the descent rate you need, a stable-approach check and optional spoken callouts. It pops up on Home and the map on final." },
  { v: "1.1.5", ic: "download", t: "Import your plan from Home", d: "Load SimBrief straight from Home and see the whole route: runways, SID, STAR and every waypoint with its airway, plus fuel, weights and times." },
  { v: "1.1.5", ic: "map", t: "Direct-to follows your MCDU", d: "Fly direct to a later waypoint and Glidepath notices within seconds, drops the waypoints you skipped from the map and navlog, and lets you put them back." },
  { v: "1.1.5", ic: "spark", t: "A Home that's ready before you fly", d: "Before a flight, Home shows your connection, sim and plan at a glance. Also fixed: the slim iPad sidebar could stay wide after Glance mode." },
  { v: "1.1.4", ic: "flight", t: "Takeoff and landing performance", d: "A new Performance page, EFB style: V1, VR, V2, flex, trim, Vapp, autobrake and runway distances for over 40 aircraft, filled in from your plan and the live METAR. Change the runway, SID and STAR right there." },
  { v: "1.1.4", ic: "layers", t: "Pick your look", d: "Settings → Look: Liquid glass, Cockpit (avionics readouts), Sunset or Neon night. It changes every screen, on every device." },
  { v: "1.1.4", ic: "spark", t: "Light mode fixed", d: "On a device set to light mode, page titles and the Home tiles were hard to read. They're clear now." },
  { v: "1.1.3", ic: "remote", t: "The code keeps you in the app", d: "Typing the code never takes you to another page. Opening your PC's address on an iPad now moves you to the newest Glidepath, already connected." },
  { v: "1.1.3", ic: "layers", t: "Polished liquid glass", d: "Soft colour drifts behind every panel, so the glass really looks like glass: brighter edges, deeper shadows, a floating sidebar and tab bar." },
  { v: "1.1.3", ic: "spark", t: "More room on iPad", d: "In landscape, the sidebar becomes a slim icon rail so the map and dashboard get the space." },
  { v: "1.1.2", ic: "remote", t: "A real autopilot panel", d: "Remote now looks like the glareshield: glowing orange displays, chunky keys and green bars that light when AP, FD or A/THR are on." },
  { v: "1.1.2", ic: "target", t: "Checklists that feel good", d: "A ring that fills as you tick, items that turn green, and a jump straight to the next checklist when you finish." },
  { v: "1.1.2", ic: "book", t: "Your rank, on your shoulder", d: "Career shows a gold-striped shoulder board for your rank. The logbook welcomes you properly before your first flight." },
  { v: "1.1.1", ic: "target", t: "Your landing, celebrated", d: "Touch down and your grade lands on screen with your fpm and g. Nail it and there's confetti." },
  { v: "1.1.1", ic: "cloud", t: "A sky that flies with you", d: "Clouds drift behind the app, the sun or moon follows the time where your aircraft is, and stars come out at night and in cruise." },
  { v: "1.1.1", ic: "spark", t: "A glowing flight card", d: "Your live flight card has a soft light running around its edge." },
  { v: "1.1.0", ic: "spark", t: "A new Home while you fly", d: "A live dashboard: the map, altitude, speed, vertical speed and fuel with their trend, your next waypoint, and the weather where you're going." },
  { v: "1.1.0", ic: "search", t: "Easier to read", d: "Bigger labels everywhere, smoother text and numbers that line up, so you can read it at a glance." },
  { v: "1.1.0", ic: "layers", t: "A cleaner, more modern look", d: "Glowing highlights, quick actions as compact buttons, and cards that react when you tap them." },
  { v: "1.0.9", ic: "remote", t: "Pair by code on any Wi-Fi", d: "Type the code on your iPad and stay right where you are. If your router blocks the direct link, Glidepath goes through its own relay instead. Your PC still checks the code." },
  { v: "1.0.9", ic: "download", t: "A new Updates page", d: "See which version of the app and the Bridge you have, check for updates and watch them install." },
  { v: "1.0.9", ic: "spark", t: "Better on iPad and phone", d: "Bigger tab bar, notifications that stay out of the way, and your live flight first on the Flight screen." },
  { v: "1.0.8", ic: "download", t: "Updates by itself", d: "The app on your iPad, phone and PC switches to the newest version by itself. The Bridge installs its updates while the sim is closed." },
  { v: "1.0.7", ic: "map", t: "Your MSFS flight plan on the map", d: "Plan in the MSFS world map (or load a .PLN) and Glidepath shows the route, SID and STAR by itself. SimBrief loads by itself too once you've saved your SimBrief name." },
  { v: "1.0.7", ic: "target", t: "Safer with the simulator", d: "The Bridge only reads your own aircraft. Sim AI traffic and the sim's SID/STAR lists are off, so they can't upset MSFS." },
  { v: "1.0.5", ic: "gear", t: "A new Bridge", d: "A cleaner Bridge window: live altitude, speed and heading, and one place to connect your iPad by code, account or QR." },
  { v: "1.0.5", ic: "search", t: "Flight cards like a tracker", d: "Tap any aircraft for a bold flight card, live data tiles and a smooth trail. Search with Ctrl+F." },
  { v: "1.0.5", ic: "cloud", t: "SimBrief without the Bridge", d: "Load your latest plan on any device and see it on the map before you start the sim." },
  { v: "1.0.4", ic: "layers", t: "Your plan on the live map", d: "Route, SID and STAR with every waypoint's planned altitude, top of climb and descent, your active leg, and holds at any waypoint." },
  { v: "1.0.4", ic: "gear", t: "Glidepath in its own window", d: "On your PC, the Bridge opens Glidepath in its own app window, already connected." },
  { v: "1.0.3", ic: "flight", t: "A full flight plan", d: "Route, every waypoint with airway, altitude and distance, where you are along it, fuel and weights." },
  { v: "1.0.3", ic: "remote", t: "Connects by itself", d: "Open Glidepath on the sim PC and it's connected. Paired devices stay paired and reconnect when the Bridge opens." },
  { v: "1.0.2", ic: "tower", t: "Online now", d: "Search any callsign or airport on the live map, see the busiest airports, follow pilots with a star, and spot emergencies." },
  { v: "1.0.2", ic: "book", t: "Your logbook, mapped", d: "Every flight on one map, a short replay video of each, and you can delete flights." },
];

function read(): string | null { try { return localStorage.getItem(KEY); } catch { return null; } }
function write(v: string) { try { localStorage.setItem(KEY, v); } catch { /* private mode: show again next time, harmless */ } }

/** Open the sheet from anywhere (Settings › What's new). */
export function showWhatsNew() { window.dispatchEvent(new Event("gp-whatsnew")); }

export function WhatsNew() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const seen = read();
    if (seen === null) write(APP_VERSION); // first ever open: nothing to compare against
    else if (seen !== APP_VERSION) { const id = setTimeout(() => setOpen(true), 900); return () => clearTimeout(id); }
  }, []);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener("gp-whatsnew", on);
    return () => window.removeEventListener("gp-whatsnew", on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  const close = () => { write(APP_VERSION); setOpen(false); };
  if (!open) return null;
  const latest = WHATS_NEW.filter((x) => x.v === WHATS_NEW[0]!.v);
  const earlier = WHATS_NEW.filter((x) => x.v !== WHATS_NEW[0]!.v).slice(0, 6);
  return (
    <div className="wn-scrim" onClick={close}>
      <div className="wn-sheet" role="dialog" aria-modal="true" aria-labelledby="wn-title" onClick={(e) => e.stopPropagation()}>
        <div className="wn-hero" aria-hidden="true">
          <svg viewBox="0 0 400 150" className="wn-sky">
            <defs><linearGradient id="wnl" x1="0" x2="1"><stop offset="0" stopColor="#5E5CE6" stopOpacity="0" /><stop offset=".5" stopColor="#64D2FF" /><stop offset="1" stopColor="#5E5CE6" stopOpacity="0" /></linearGradient></defs>
            <path className="wn-arc" d="M-10 130 C 120 10, 280 10, 410 130" fill="none" stroke="url(#wnl)" strokeWidth="2.5" strokeLinecap="round" />
            <g className="wn-plane"><path d={PLANE} fill="#fff" /></g>
            {[[40, 30], [90, 70], [160, 22], [250, 55], [330, 28], [370, 80], [210, 100]].map(([x, y], k) => <circle key={k} cx={x} cy={y} r={k % 2 ? 1.2 : 1.8} className="wn-star" style={{ animationDelay: `${k * 0.35}s` }} />)}
          </svg>
          <div className="wn-ver">Glidepath {APP_VERSION}</div>
        </div>
        <div className="wn-body">
          <h2 id="wn-title">What's new</h2>
          <div className="wn-cards">
            {latest.map((x, k) => (
              <div className="wn-card" key={x.t} style={{ animationDelay: `${150 + k * 90}ms` }}>
                <span className="wn-ic">{Icon[x.ic]()}</span>
                <div><b>{x.t}</b><p>{x.d}</p></div>
              </div>
            ))}
          </div>
          {earlier.length > 0 && <>
            <p className="wn-h">Recently</p>
            <ul className="wn-list">
              {earlier.map((x, k) => <li key={x.t} style={{ animationDelay: `${450 + k * 60}ms` }}><span className="wn-tag">{x.v}</span><div><b>{x.t}</b><span>{x.d}</span></div></li>)}
            </ul>
          </>}
        </div>
        <div className="wn-foot">
          <a className="btn" href="#/updates" onClick={close}>All updates</a>
          <button className="btn primary" onClick={close} autoFocus>Continue</button>
        </div>
      </div>
    </div>
  );
}

const PLANE = "M15 0C15-1.3 13.4-2.2 11.5-2.2H3L-5.5-14h-3l4 11.8H-11L-14.5-7h-2l1.6 4.8V2.2L-16.5 7h2L-11 2.2h6.5l-4 11.8h3L3 2.2h8.5C13.4 2.2 15 1.3 15 0z";
