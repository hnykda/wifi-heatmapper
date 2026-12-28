---
title: Getting started
description: Install the app and map the Wi-Fi coverage of your first floor plan in about ten minutes.
order: 1
---

# Getting started

Wi-Fi Heatmapper measures Wi-Fi signal strength, and optionally speed, at the
spot you click on a floor plan, then draws heat maps of the results. You walk
around with a laptop; the heat maps show which rooms have a weak signal, where
a mesh node or extender would help, and whether a slow connection is really
the Wi-Fi's fault.

It runs on macOS, Windows and Linux. Your surveys stay on your computer:
they are plain JSON files, there is no account and no cloud. The app sends
only [anonymous usage counts](privacy.md), which you can turn off.

## Install

Download the app for your system from the
[latest release](https://github.com/hnykda/wifi-heatmapper/releases/latest):
a `.dmg` for macOS (13.5 Ventura or later), an installer for Windows, a
`.deb` or AppImage for Linux. On a Mac you can use [Homebrew](https://brew.sh) instead, which also installs
iperf3:

```bash
brew install --cask hnykda/tap/wifi-heatmapper
```

The apps are not signed, so macOS and Windows warn you the first time you open
them. [Installing the app](install.md) walks through that for each system.
Prefer a terminal? See [running from source](run-from-source.md).

On a Mac, click **Allow Location access** once (the app offers it above the
floor plan, and it is in Settings): macOS then lets the app see your
network's name. Your location itself is not used.

## Signal only or with speed?

Every survey measures the signal. It can also measure speed: how fast data
actually moves between this laptop and a second computer on your network.
You choose under **What to measure** in Settings, separately for each
survey. New surveys start with **Signal only**.

|               | Signal only                        | Signal and speed                                                                                             |
| ------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Setup         | Nothing                            | iperf3 on two computers; one stays put, wired if possible                                                    |
| Time per spot | About 2 s                          | About 6–10 s                                                                                                 |
| Tells you     | Where coverage is weak             | What speed you actually get; catches interference and slow links that look strong                            |
| Limits        | A strong signal is not always fast | A server on Wi-Fi roughly halves the result; the optional fixed-rate (UDP) test stops at 100 Mbps by default |

Start with signal only to find the weak rooms. Add speed when you want to
know whether the Wi-Fi is really what makes a connection slow, or to compare
before and after a change. [Measuring speed](throughput.md) explains the
setup.

## Your first survey

The app opens on the **Floor plan** tab with a demo flat and sample
measurements, so you can look at the **Heat maps** tab before you measure
anything.

1. **Your floor plan.** Click **Upload your floor plan** at the top, or
   paste or drop the file on the page. It can be an image or a PDF. A
   photo of a pencil sketch is fine; it does not need to be to scale (see the
   [FAQ](faq.md#how-do-i-make-a-floor-plan)). **Measuring** starts at
   **Signal only**; to measure speed too, [set up speed tests](throughput.md).
2. **Measure.** Stand somewhere, click that spot. The app measures the
   signal (and speed, if the survey measures it) and drops a coloured dot
   there. Do this in every room, twice in big ones, and near the outer walls.
3. **Heat maps.** Drag the radius until neighbouring spots merge into one
   surface. Download the maps you need.
4. **Survey points.** Check, switch off or delete individual measurements,
   or export everything as CSV.

**A second floor (or house)?** Upload its floor plan at the top of the page. The new
survey starts with the speed settings of the one you used last, so the
speed test server is already filled in. To bring over access point names or
the heat map look too, use **Copy settings from…** in Settings, under
**This survey**.

![Signal strength heat map](../images/heatmap.jpg)

Green is good: -67 dBm or better, enough for video calls. Yellow is usable
but shaky, and red is too weak for a reliable connection. [Using the app](using-the-app.md)
explains every tab and setting.

**What this shows**, above the maps, names the spots that stand out, once you
have three points.

### Weak or slow spots

Red and yellow patches are the weak spots and dead zones. If a whole wing is
weak, move the router towards it or add a mesh node or access point about
halfway between the router and that area. To see whether it helped, click
**Keep as before** on the **Heat maps** tab first, then measure the points
again ([before and after](using-the-app.md#before-and-after)). If the signal is strong but the speed is low, coverage
is not the problem: look at a crowded channel, interference, or the
connection behind the router.

If the computer stayed on a clearly weaker access point than another one it
could hear, coverage is not the problem either: the device holds on to the
far one. Turning Wi-Fi off and on makes it choose again. To make devices
switch sooner, look for a "roaming" or "fast roaming" setting on your access
points, or lower the transmit power of the one they hold on to.

### More help

**Rather be guided?** An AI agent such as Claude can plan the survey, tell
you where to stand, take each measurement once you say you're there, and
explain the result: see [Using it with an AI agent](mcp.md).

**Something odd?** Click the **?** in the bottom-right corner and choose
**Report a problem**. Wi-Fi behaves differently on every system, so reports
really help (see the [FAQ](faq.md#something-went-wrong-how-do-i-report-it)).

## Try it without any hardware

Running from source, `npm run dev:mock` fakes the measurements, so you can
explore the app on any machine without a Wi-Fi card, sudo or iperf3. The
header shows a "Mock data" badge while it is on.
