# QR Browser Tab Scanner

A Chrome extension that scans the QR code visible in your current tab as soon as you open it.

## Features

- Instant scan of the visible part of the page
- Scan from an image file
- Opens web links automatically (can be turned off)
- History with search, copy, delete and CSV export
- Records page URL, page title, website, IP addresses, date (dd/mm/yyyy) and time
- Detects links, Wi-Fi, email, phone, contact and plain text
- Dark theme, beep, auto copy and other switches

## Installation

1. Download this repository (**Code > Download ZIP**) and unzip it.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the folder that contains `manifest.json`.

## Usage

Open a page showing a QR code and click the extension icon.

## Privacy

Scan history is stored locally in Chrome. When **Look up IP addresses** is on (the default), website names are sent to Google DNS (`dns.google`), and `api.ipify.org` is contacted to get your public IP.

## Limitations

- Only the visible part of the page is scanned.
- Chrome's own pages and the Chrome Web Store cannot be scanned.

## Tech

Manifest V3, plain HTML, CSS and JavaScript, and [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0).
