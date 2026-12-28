---
title: Using the app
description: Every tab and setting: floor plans, measuring, heat maps and colour scales, survey points.
order: 3
---

# Using the app

wifi-heatmapper has four sections, shown as tabs in the header: **Floor
plan** (where the app opens), **Heat maps**, **Survey points** and
**Settings**.

The bar above every tab shows the survey you are working on:

* **Floor plan** – the image you click on. Pick a saved one from the menu, or
  **Upload your floor plan** (PNG, JPEG, WebP or PDF; a photo of a sketch
  works fine). See [adding a floor plan](#adding-a-floor-plan). Each floor plan keeps its own survey in
  `data/surveys/<name>.json`. The app starts on "Demo flat.png", a demo
  plan with sample measurements; upload your own to start a real survey.
* **Measuring** – **Signal only** or **Signal and speed** (with the speed test
  server's address). Choosing speed without a server set takes you to
  Settings to enter one.
* **Points** and when the last one was measured. In a speed survey a warning
  appears when no server is set or the newest point was saved without speed.

The header also has a light/dark switch and an "i" button that opens the
About dialog with the version, OS and iperf3 details, and **Open folder** to
see your survey files. The **?** in the
bottom-right corner opens the guide for the tab you are on, what's new, and
**Report a problem**, which fills in a bug report for you (see the
[FAQ](faq.md#something-went-wrong-how-do-i-report-it)).

There is no separate tutorial: a hint above the floor plan says what to do
next. Click where you are standing, then walk to another room and click
again, and after a few spots it points you to the heat maps. It disappears
once the survey has a dozen points. In the desktop app on macOS, **About
WiFi Heatmapper** in the app menu opens the same About dialog.

### Adding a floor plan

* **Upload your floor plan** takes a PNG, JPEG or WebP image (up to 40 MB) or
  a PDF (up to 100 MB).
* **Paste** (Ctrl+V, ⌘V on a Mac) a screenshot or a copied file, or **drop**
  a file, anywhere on the page. A pasted picture is named after the date and
  time. This is off while a dialog is open or a measurement runs, and
  pasting into a text field works as usual.
* **A PDF** is turned into an image on your computer. If it has several
  pages, you choose the one with the floor plan. A PDF with a password
  can't be opened: save a copy without it, or take a screenshot.
* **Import an exported survey**, in the floor plan menu, adds a floor plan
  together with its points and settings, from the file **Export JSON** or
  **Download** gives. You can drop that file on the page too. It never
  replaces anything: if the name is taken, the import gets a number, such as
  "Home 2.png".

  Files exported before version 1.1 have no image in them. Add the floor
  plan image first, under the name it had, then import the file.

## Settings

![Settings](../images/settings.png)

Settings has three parts: **Measurement**, **This survey**, and an
**Advanced** group (access point names, usage counts). The heat map colours
are on the [Heat maps](#heat-maps) tab.

* **Survey file** – where this floor plan's survey is saved, with
  **Download** for a copy that has the floor plan image in it too. To open
  it on another computer, [import it](#adding-a-floor-plan) there.
* **Delete this floor plan** – removes the image and its survey, after
  asking.
* **Settings from another survey** – **Copy settings from…** copies settings
  of another floor plan's survey into this one. Pick the survey, then tick
  what to copy:
  * **Speed settings** (ticked to start with) – what to measure, the speed
    test server, the test duration and extra iperf3 options;
  * **Access point names**;
  * **Heat map look** – spot size, opacity, colours and the fixed colour
    scales set on the Heat maps tab. The spot size is in floor-plan pixels,
    so it fits best between images of a similar size.

  The points, the floor plan image and its size are never copied, and
  neither is the sudo password.
* **What to measure** – **Signal only** (nothing to set up, about 2 seconds
  per spot) or **Signal and speed** (needs iperf3 on this computer and on a
  second one, about 6 to 10 seconds per spot). Each survey keeps its own
  choice. A new survey starts with the speed settings (what to measure,
  server, duration and extra iperf3 options) of the survey you saved last, and says so
  under **Measurement**: "Speed settings copied from …". The very first
  survey starts with signal only. See
  [signal only or with speed?](getting-started.md#signal-only-or-with-speed)
  The settings below appear only for speed:
  * **Speed test server (uses iperf3)** – the address of the second computer,
    which runs `iperf3 -s`: `192.168.1.10`, `nas.local`, `host:port` or
    `[IPv6]:port`.
  * **Test connection** and the checklist under it – whether iperf3 is
    installed on this computer and whether the server answers, plus a
    reminder to wire the server to the router.
  * **Test duration** – seconds per test, 5 by default. Below 3 the
    numbers read low and jump around.
  * **Jitter and lost packets** – also runs fixed-rate (UDP) tests in both
    directions, for jitter and lost packets. Off for new surveys; it doubles
    the time per spot.
  * **Advanced: iperf3 options** – extra iperf3 options for each test,
    separated by spaces, such as `-P 4` (four parallel streams). The app
    sets the server, port, duration, download/upload and TCP/UDP itself; the
    field shows the whole command. Surveys from before 0.8 stored whole
    commands; their extra options are kept, and a command with shell syntax
    (pipes, `;`, redirects) is replaced by the defaults.
* **Scan all access points** – the signal reading comes from the one
  access point your computer is connected to. With this on, each spot also
  records every access point in range, on every band, so the Heat maps tab
  can show [what each of them covers](#scanned-signal). It adds about
  5 seconds per spot. Off for new surveys; a home with one router doesn't
  need it. On macOS it needs the desktop app's Wi-Fi helper with Location
  access allowed. If a scan fails, the point is still saved, without the
  scan, and the panel says why.
* **sudo password** – needed only where reading the signal needs it: on
  macOS without the Wi-Fi helper (running from source) and on Linux when
  `iw` is refused. You don't have to set it up front: when a measurement
  needs it, the measurement panel asks for it and measures the same spot
  again. The app's server holds it in memory for as long as the
  app runs, so measurements an [AI agent](mcp.md) starts can use it too. It
  is never written to disk, never sent back to the page, and gone when the
  app restarts; emptying the field forgets it. Not shown on Windows, in
  Docker, in mock mode, or when the Wi-Fi helper makes it unnecessary.
* **Access point names** – optional names for access points, by MAC address
  (BSSID), shown instead of the address in point details, the table and the
  CSV export. **Measured, not named yet** lists the addresses this survey has
  measured, so you only type the name. One access point often has an address
  for each band: give them one name, or end each name with the last
  characters of its address, such as `living-room-e830`. End a MAC
  address with `*` (for example `aa:bb:cc:dd:ee:*`) to name every BSSID that
  starts with it, such as the per-band BSSIDs of one access point. An exact
  MAC address wins over a prefix, and a longer prefix wins over a shorter one.
  A name set here wins over the name of an access point marker, so each
  radio of a marker can have its own ("Office 5G").
* **Usage counts** – turns the anonymous usage counts (installs, app starts,
  number of measurements) on or off for this computer, shows the exact event
  that is sent and when the last one went out, and says why they are off if
  an environment variable or mock mode turns them off. See
  [Privacy and usage counts](privacy.md).

## Floor plan

![Floor plan](../images/floorplan.png)

Stand where you want to measure and click that spot. On macOS, if the Wi-Fi
helper can't see network names yet, a note above the plan offers **Allow
Location access**: macOS shares the network name and access point only with
apps that have Location access (your location itself is not used).

A pulsing dot marks the
spot while the measurement runs; the panel in the corner shows progress and
has a Cancel button. In a signal-only survey it shows the signal and "Speed:
not measured (signal only)"; with speed it shows download / upload (and the
fixed-rate UDP results, if they are on) as they come in. When it finishes, the dot is
coloured by signal strength and labelled with the percentage.

The app's server takes the measurement and saves the point, so closing or
reloading the page while it runs doesn't lose it: open the app again and
the point is there (a page opened meanwhile shows the progress too).
Cancel stops at once, even in the middle of a speed test, and nothing is
saved. One measurement runs at a time; other open pages of the same survey
show its progress, and so does a measurement an [AI agent](mcp.md) starts.

If the survey measures speed but the speed test could not run (iperf3 not
installed, no server, server not answering), the point is still saved: the
panel says **Saved without speed**, gives the reason and stays open until you
dismiss it. See [when the speed test can't run](throughput.md#when-the-speed-test-cant-run).

Click a dot to see its details (signal, noise and signal-to-noise ratio
where measured, network, access point, speed and, in a survey that
[scans all access points](#settings), the folded list of access points in
range), switch it off (it is then ignored by the heat
maps) or delete it.

**Name a point** to find it again: click its name at the top of the
details (`Point_1` until you name it), type a name such as "Kitchen" or
"Desk upstairs" and press Enter, or click elsewhere. Escape cancels; an
empty name goes back to the id. Names are up to 60 characters. The name is
shown instead of the id in the details, the points table and the CSV; the
id stays as it is. The measured values can't be edited: a point shows what
was measured.

**Measure a point again** after you moved a router or when a reading looks
wrong: stand at the point, click its dot, then **Measure again**. The new
reading replaces the old one; the point keeps its name, its place and
whether it is used in the heat maps. If you cancel or the measurement
fails, the old reading stays.

**Move a misplaced point**: drag its dot to where you measured. Its measured
values don't change.

**No Wi-Fi at a spot?** When your computer is not connected there, the
measurement can't read a signal. If that is because the Wi-Fi doesn't reach
the spot, click **Save as no signal** in the panel: the point is saved with
0% and no speed, shows as "No signal", and the heat map covers the gap. The
button appears only when Wi-Fi is on but not connected, not when the
reading failed for another reason, such as a missing permission or Wi-Fi
being switched off. Check that your computer would normally join the
network by itself, or a spot with good signal could be saved as a dead one.

**Mark your access points.** Click **Add access point**, then click
where the router or mesh node is. A dark square with an icon marks it,
here and on every heat map, so you can compare where the access points
are with the coverage you measured. Click the marker to:

* name it ("Living room", "Upstairs") and add a note, such as the model,
  how high it hangs or which way the antennas point. Both save when you
  click elsewhere;
* pick its icon: router, mesh node or extender, or outdoor access point;
* tick what was **measured from this access point**. The list shows the
  access points (BSSIDs) your measurements connected to, nearest to the
  marker first, with their band, network and number of points. A router
  often has one per band, so in a home with one router you tick the one
  or two listed. The points measured on them then show the marker's
  name instead of a MAC address, in their details, the points table and
  the CSV, and while the marker is selected, points from other access
  points fade, so you see what it covers. In a survey that
  [scans all access points](#settings), the list also has the radios of
  your network that no point was connected to, ordered by where each was
  heard best.

A BSSID that has a name in [Access point names](#settings), such as
"Office 5G", keeps it when you tick it; the list shows that name. Renaming
the marker renames the points that show its name. Removing a marker moves
its name to Access point names, so its points keep it.

Drag a marker to move it, or click **Remove** in its details. Escape
cancels placing one. A marker is only a pin: it takes no measurement and
doesn't change the heat maps, so if you move or add an access point,
measure the spots around it again.

On Linux, measurements use the first connected managed Wi-Fi interface,
ignoring monitor, AP and P2P devices. If the link is disconnected or its
signal information is incomplete, the measurement reports an error instead
of saving an empty reading. A disconnected link can be saved as no signal.

**Zoom and pan.** The plan first shows whole, fitted to the window's
width and height, so a tall plan doesn't run off the screen. To look
closer:

* the buttons in the plan's top-right corner zoom out, zoom in (up to
  800%) and go back to the whole plan (**Fit to view**); the number
  between them is the zoom, where 100% is the whole plan;
* hold Ctrl (⌘ on a Mac) and turn the mouse wheel, or pinch on a trackpad
  or touch screen, to zoom in or out where the pointer is. The wheel alone
  scrolls the page as usual;
* drag the plan to move around it. A drag never measures or selects a
  point; only a click that stays put does. Dragging a point or an access
  point marker moves that instead;
* after clicking the plan (or tabbing to it), **+** and **-** zoom, **0**
  fits and the arrow keys move around.

Dots and their labels keep their size on screen at any zoom. The zoom is
not saved: it goes back to the whole plan when you pick another floor
plan or reload the page.

In mock mode, "Add sample points" fills the plan with synthetic points.

## Heat maps

![Heat maps](../images/heatmaps.png)

Tick the measurements you want to see. Your choices stay as they are, for
each survey, until you reload the page.

**What this shows**, above the maps, says in words what stands out, from the
points that are switched on:

* **weak spots**: signal below 40% (-76 dBm), red on the map;
* in a survey that [scans all access points](#settings), spots where the
  **computer stayed on a clearly weaker access point** than another one of
  the same network that it could hear on the same band. Clearly means 12 dB,
  the difference at which a [Mac itself would
  switch](https://support.apple.com/102002). Spots with a good signal anyway
  (55% and up) don't count;
* **slow spots with a good signal**: download below 25 Mbps where the signal
  is 55% or better.

If nothing stands out, it says so in one line. With fewer than three points
it stays hidden. [Weak or slow spots](getting-started.md#weak-or-slow-spots)
explains what you can do.

By default, signal strength uses a 0–100% scale. Speed is red below 5 Mbps,
yellow up to 25 and green from there, and the green gets darker towards 1000
Mbps, whatever your fastest spot is (see
[what the speed colours mean](how-it-works.md#what-the-speed-colours-mean)).
Jitter runs from 0, green, to 90 ms, red, and lost packets from 0 to 5%;
values above that are red too. Retransmits run from 0 to the map's maximum,
or to 100 if that is lower.

The **Speed** maps (download speed, upload speed and the fixed-rate UDP
tests) appear once at least one point has a speed reading. Until then a line
under the list says the survey measures signal only, with a link to
Settings. **Speed detail** picks what each speed map shows: speed in Mbps,
jitter (variation in delay), lost packets in percent of those sent, or
resent data (retransmits).

**Signal-to-noise ratio** (RSSI minus the noise floor, in dB; 0–50 dB by
default, higher is better) uses only points with a noise reading. macOS and
Linux drivers that report noise in `iw dev <interface> survey dump` record it;
Windows does not, so the option is greyed out for surveys without noise.

### Scanned signal

**Signal strength** shows the access point your computer was connected to
at each spot, and a computer often holds on to a far access point while a
nearer one is in range. If the survey
[scans all access points](#settings), tick **Scanned signal** to see what
each access point reaches:

* **Network** – the network to show. It starts on the one your survey was
  connected to; the other networks in range (your neighbours') are in the
  list too.
* **Best signal** – one map: at each spot, the strongest access point of
  that network. Where it is much greener than the Signal strength map, your
  devices are staying on the wrong access point.
* **Per band** – one map each for 2.4, 5 and 6 GHz.
* **Per access point** – one map per access point. The radios that share a
  name (a marker's, or one from **Access point names** in Settings) are one
  map; a radio without a name gets its own, labelled with band and address.

A spot whose scan heard none of a map's access points counts as 0%. A spot
measured without a scan is left out. These maps use the Signal strength
colour scale. Until you tick **Scanned signal**, the tab looks the same as
without scans.

Under **Colour scales** (folded away until you open it), turn on a fixed scale for a map and edit its
**Lower** and **Upper** values. Each map has independent bounds: download,
upload and the two fixed-rate (UDP) tests do not share ranges, even for the
same parameter. Signal strength has its own range too. The first time you
enable a fixed scale, it starts from the map's automatic range (for speed,
from 0 to the map's maximum). While a
field is empty or invalid, the last valid range stays active. Use identical ranges in your before and after
surveys to compare them. Ranges are saved with each survey.

Speed bounds use Mbps, jitter uses ms, lost packets use percent,
retransmits use counts, and signal bounds use percent even when its legend shows dBm. The map, legend
and downloaded PNG all use the chosen range. Values outside it use the
endpoint colours; measurements are unchanged. Green is always the good end:
high for signal and speed, low for jitter, lost packets and retransmits. A
fixed speed scale spreads the colours evenly between its two values. Turn off the fixed scale to restore automatic
scaling. Your saved bounds are retained while off, including across reloads;
turning it on again restores them rather than freezing a new automatic range.

**Colours and opacity** opens the colour stops for signal strength (0% =
-100 dBm, 100% = -40 dBm) and how much the overlay covers the floor plan at
the strongest and weakest signal. By default the map is red below 40%
(-76 dBm), yellow up to 55% (-67 dBm) and green from there; see
[Signal strength in percent and dBm](how-it-works.md#signal-strength-in-percent-and-dbm)
for why. Once you change the colours, speed maps use yours too, spread from 0
to each map's maximum. **Reset to default** brings back these colours after you change
them.

**Show readings at points** puts each measurement's value on the spot where
it was taken. The units follow the map: percent or dBm for signal strength,
dB for signal-to-noise ratio, Mbps for speed, and so on. Each map labels its
own reading, so the numbers match its colours. The label sits on a translucent
version of the point's dot colour from the floor plan, at 50% opacity by
default. Under the switch, **Text size** makes the numbers smaller or larger,
**Background opacity** changes how much of the map shows through, and **Text
colour** sets the number's colour. Turn it off to keep the map clean;
downloaded PNGs include the labels when it is on.

![Readings at points](../images/heatmap-reading-labels.png)

**Radius** controls how far each point's influence reaches. It starts at an
automatic value based on how spread out your points are; drag it until
neighbouring spots merge into one surface.

Hover a map to enlarge or download it. Downloaded PNGs include the legend and
a caption with the floor plan name, point count and date. An enlarged map
zooms and pans like the floor plan: the buttons in its corner, Ctrl (⌘) +
wheel or a pinch, dragging, and **+** / **-** / **0**.

### Before and after

Find out whether moving a router, adding an access point or changing a setting
helped:

1. On the **Heat maps** tab, click **Keep as before**, above the maps. The
   app keeps every point's reading. Do this first: measuring a point again
   replaces its reading.
2. Make your change.
3. On the **Floor plan** tab, stand at each point again, click its dot and
   choose **Measure again**. You don't have to do them all.

The **Heat maps** tab then shows each map twice, before and after, in the same
colours, and says at how many points the signal and download speed got better
or worse. Readings always differ a little, so a change only counts from 10%
of signal (6 dB), or a quarter of the speed and at least 5 Mbps. Points you
have not measured again look the same on both maps and are left out of the
count.

**End comparison** removes the earlier readings and keeps the current ones.
To compare with a later change, end it and keep the readings again.

## Survey points

![Survey points](../images/points.png)

Every measurement in the survey. Sort by any column, show more columns
(signal in dBm, channel, Wi-Fi standard, coordinates, and more), filter,
switch points off, delete a selection, or export everything: **Export CSV**
for a spreadsheet, **Export JSON** for the whole survey (points, settings
and the floor plan image) in one file, which you can
[import](#adding-a-floor-plan) again here or on another computer. The sudo
password is never in it. The
**Name** column shows each point's name (its id, such as `Point_3`, until
you name it; the id column is under **Columns**); click it to rename the
point, the same way as in its details. Each access point gets its own
colour in the **Access point** column and in a point's details, so points
on the same access point are easy to spot. The CSV has it in the `label` column. The
download and upload columns appear once a point has a speed reading.
A test that did not run shows as "—" (an empty cell in the CSV); a test
that ran and got nothing through shows as 0, a real dead spot. A spot saved
as no signal has 0 percent and an empty dBm cell in the CSV.
