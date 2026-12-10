---
public: true
order: 11
---

# Accessibility

_Last updated 10 December 2026._

Collated should work for everyone, by keyboard, by touch, with a screen reader and at any zoom. This page says what we aim for, what we test, what we know falls short, and how to tell us about a problem.

## What we aim for

[WCAG 2.2](https://www.w3.org/TR/WCAG22/) at level AA, for the app, its tool pages and this guide.

## What we test

Every change to Collated is checked in a real browser (Chromium) before it ships:

- **Automated checks:** [axe](https://github.com/dequelabs/axe-core) looks for WCAG A and AA problems on about seventy screens and states, such as the home page in light and dark, the workspace, every export option, the crop, black-out and fill and sign editors, dialogs, error messages, the tool pages, the guide and a phone-sized screen. A change that adds a problem doesn't ship.
- **Keyboard:** the main job, from adding files to saving the PDF, is done with the keyboard alone, including moving a page with the arrow keys and undoing. Focus is checked so it never drops to the top of the page when a menu, dialog or page closes. Every shortcut is on the [Keyboard](keyboard.md) page.
- **Screen readers:** what a screen reader hears is checked for the main steps: files coming in, a page being picked up, moved and dropped ("Page moved to position 2 of 4"), and an undo ("Undone: removed page 1").
- **Touch:** on phones and tablets every control in the app is at least 44 by 44 pixels, measured at 375 and 390 pixels wide, and the main job is done by touch alone at those sizes. On the tool pages and this guide, every button and link is at least 24 by 24 pixels.
- **Motion and colour:** with reduced motion turned on in your device's settings, animations are cut to almost nothing. The axe checks include colour contrast, in both the light and the dark theme.

## What we know falls short

- **The PDFs Collated makes aren't tagged.** They have no structure for a screen reader to follow, and pictures in them have no descriptions. Turn on **Make text searchable** when you export, and the words on your pages are in the PDF as text, which most PDF readers can read aloud, copy and search.
- **Fill and sign on a phone held sideways** leaves little room for the page. Turn the phone upright while you sign.
- **High-contrast modes** (such as Windows Contrast themes) aren't part of our checks yet.
- **Real phones and screen readers.** Our checks run in a desktop browser, set to phone sizes and touch. We haven't yet tested every step with VoiceOver on an iPhone or TalkBack on Android.
- **Drawing a signature** needs a finger, stylus or mouse. You can type your name or photograph a signature instead (see [Filling in and signing a page](signing.md)).

## Tell us about a problem

If something in Collated is hard or impossible to use for you, please [open an issue on GitHub](https://github.com/mtblck/collated/issues) and say what you were trying to do, and with which browser, device and assistive technology.
