---
title: How it works
description: Where the readings come from on each system, what the signal percentage means, and how the heat map is drawn.
order: 5
---

# How it works

The app is a small local web server with a browser interface. The desktop app
is the same server in its own window. When you click the floor plan, the
server reads the Wi-Fi signal with the tools your system already has, runs
the speed tests with iperf3 if the survey measures speed, and saves the point
to the survey file.

![One measurement: the laptop at a spot on the floor plan reads the Wi-Fi signal from the router, optionally runs a speed test against a second computer wired to the router, and a coloured dot appears on that spot](../images/one-measurement.svg)

Each measurement reads the Wi-Fi signal three times (before, between and
after the speed tests, if any) and stores the average. Whether the speed
test can run (iperf3 installed, server set and answering) is checked the
same way on every system; if it can't, the signal is saved without speed
and the app says why.

The app's server runs the measurement and saves the point itself, so
closing or reloading the browser tab meanwhile doesn't lose it, and Cancel
stops it at once. Nothing runs through a shell: the speed test server and
iperf3 options you type reach iperf3 as plain arguments, never as a command.

## Where the readings come from

| System | Wi-Fi signal | Notes |
|---|---|---|
| macOS | CoreWLAN, through the app's small Wi-Fi helper | No password. The helper needs Location access to see the network name. From source without the helper: `wdutil` (needs sudo) and `ioreg`. |
| Windows | Native Wifi API (`wlanapi.dll`) | Part of Windows, works in any display language. `netsh` is the fallback. On Windows 11 24H2 and later, Location services must be on. |
| Linux | `iw` | `nmcli` is optional: only **Scan all access points** needs it. Uses the first connected managed Wi-Fi interface. |
| All | `iperf3` | Only for speed tests. See [measuring speed](throughput.md). |

Where the system reports it, each point also stores the **noise** level in
dBm: macOS does, and so do Linux drivers that print noise in
`iw dev <interface> survey dump` (many do; Intel's often don't). Windows
doesn't. The signal-to-noise ratio is the signal minus the noise, in dB:
the higher the better. As a rule of thumb, 25 dB and more is good, and
below about 15 dB a connection struggles even when the signal looks strong. The **Signal-to-noise ratio** heat map uses
only the points that have it.

## Connected signal and scanned signal

A point's signal is what your computer hears from the access point it is
connected to. That is what your computer gets, but it says nothing about the
other access points: with two of them, a laptop that stays on the far one
makes the near one's room look weak.

With **Scan all access points** on (Settings), each measurement first asks
the Wi-Fi card for every access point in range, on every band, and keeps
the list with the point: network name, address (BSSID), band, channel and
signal. The **Scanned signal** heat maps are drawn from these lists. A scan
takes about 5 seconds and briefly takes the card off its channel, so it
runs before the speed test, not during it.

| System | The scan uses |
|---|---|
| macOS | CoreWLAN through the Wi-Fi helper. It needs Location access: without it macOS hides the addresses, and the point is saved without the scan. |
| Windows | Native Wifi API (`WlanScan`, then the list of access points after 4 seconds, as Microsoft documents it). If Windows can't start a scan, the point is saved without one rather than with an old list. |
| Linux | NetworkManager: `nmcli device wifi list --rescan yes`, which waits for a new scan. |

A scanned value can differ from the connected reading at the same spot by
a few percent: the connected one is an average of three readings, the scan
is one.

## Signal strength in percent and dBm

Each point stores both the RSSI in dBm and a percentage. The app treats
-40 dBm, typical a couple of feet from an access point, as 100%, and
-100 dBm as 0%, in a straight line between them.

The default heat map colours use three bands:

- **Green, 55% and up** (-67 dBm and better): good. Video calls and
  streaming work reliably. -67 dBm is the usual minimum that Wi-Fi network
  designers plan for, for example in Cisco's guides for Wi-Fi phones.
- **Yellow, 40–55%** (-76 to -67 dBm): usable, but calls can stutter and
  speed drops. Devices start looking for a better access point here.
- **Red, below 40%** (worse than -76 dBm): too weak for a reliable
  connection.

Each colour blends into the next over a couple of dB just below the line, so
the band edges show up on the map as soft contour lines.

| dBm | Percent |
|---|---|
| -40 | 100% |
| -50 | 83% |
| -55 | 75% |
| -60 | 67% |
| -65 | 58% |
| -67 | 55% |
| -70 | 50% |
| -76 | 40% |
| -80 | 33% |
| -90 | 17% |
| -100 | 0% |

Each 3 dB drop halves the received power, so 75% (-55 dBm) is already about
one thirtieth of the power at 100%. The colour stops are editable under
**Colours and opacity** on the Heat maps tab.

## What the speed colours mean

Speed maps have one scale for every survey, so a speed keeps its colour
however fast the best spot is. The limits come from what people do with a
connection:

| Colour | Speed | Enough for |
|---|---|---|
| Red | below 5 Mbps | HD video struggles. [Netflix](https://help.netflix.com/en/node/306) and [YouTube](https://support.google.com/youtube/answer/78358) ask for 5 Mbps for one full HD stream, and a 1080p [Zoom](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0060748) call needs 3 to 4. |
| Yellow | 5–25 Mbps | Video calls and full HD. 4K is borderline: Netflix asks for 15 Mbps, YouTube for 20. |
| Green | 25 Mbps and up | A 4K stream with something to spare. |
| Darker green | 100, 300, 1000 Mbps | Large downloads: 10 GB takes about 13 minutes at 100 Mbps and under 2 at 1000. |

The steps of the legend are not even (0, 5, 25, 100, 300, 1000 Mbps), so
slow spots and fast spots can both be told apart. Speeds above 1000 Mbps look
like 1000. The limits are per device: several people streaming at once
need the sum.

A [fixed scale](using-the-app.md#heat-maps) or colours you changed yourself
replace this scale: the colours are then spread evenly over the map's range.

On the jitter, lost packets and retransmits maps low is good, so there 0 is
green and high values are red. Jitter is green up to about 40 ms and lost
packets up to about 2%, the most
[Zoom](https://developers.zoom.us/docs/rtms/latency-targets/) recommends for
calls; from about 55 ms and 3% they are red. There is no such limit for
retransmits: that map runs from 0 to its highest value, or to 100 if that is
lower.

## How the heat map is drawn

![From points to a heat map: coloured dots, one per measurement, spread out and blend into one continuous map, green near the router and yellow to red far from it](../images/points-to-heatmap.svg)

The heat map uses inverse distance weighting: each pixel takes a weighted
average of the survey points around it, and closer points weigh more. Points
only reach as far as the **Radius** on the Heat maps tab. It starts at a value
computed from how densely your points cover the plan; drag it until
neighbouring spots merge, or back to zero to return to the automatic value.

Values are scaled to the colour range before averaging and clamped only
after, so a measurement outside a fixed colour scale still pulls on its
neighbours. The drawing runs on the GPU with WebGL.

## Network names on macOS

Since macOS 15, apps only see the network name (SSID) and access point
address (BSSID) if they have Location access. The desktop app and the
optional helper ask for it once; nothing looks up where you are. Without it,
or when running from source with `wdutil`, names show as `<redacted>`
(see the [FAQ](faq.md#why-do-i-see-redacted-instead-of-a-network-name)).
