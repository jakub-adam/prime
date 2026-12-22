# iPhone Shortcut: three changes

What you get: steps, distance and flights become right, and your Health data uploads by itself when you open the Claude app.

Do the parts in this order. Part 1 changes your current Shortcut, and part 2 copies it, so you only make the change once.

**Don't use the Shortcuts AI (Apple Intelligence) for any of this.** It drops the token and the upload steps. Do every step by hand.

Names in `code` have to be typed exactly. iOS may word a button a little differently.

## 1. Add the source of each sample

Your iPhone and your Watch both count steps. Without the source, Prime can only add them together, which is too high. With it, Prime uses the larger of the two, like a full import does.

1. Open **Shortcuts**, find your Prime Shortcut, tap **•••** on it.
2. Scroll to the **Dictionary** that has the key `today`. Tap the value next to `today` (it says how many items it has).
3. Find the row `steps`. Look at the name of the blue variable in it and remember it.
4. Tap **Add new field** → **Text**. Type the key `steps_source`.
5. Tap the empty value next to it → **Select Variable** (above the keyboard) → tap the result of the **Find Health Samples** action that finds your steps.
6. Tap the variable you just added. In the list of details, tap **Source**. Tap **Done**.
7. Do steps 4 to 6 again for these two:

   | Key | Variable |
   |---|---|
   | `distance_km_source` | the Find Health Samples result for Walking + Running Distance |
   | `flights_source` | the Find Health Samples result for Flights Climbed |

8. Tap **Done**, then run the Shortcut once.

**Check:** in Prime, open Health → Steps. The note "iPhone + Watch, may be too high" is gone. If it's still there, the variable in step 5 was not the same one that `steps` uses.

## 2. Make a copy that doesn't open Prime

1. In **Shortcuts**, touch and hold your Prime Shortcut → **Duplicate**.
2. Tap **•••** on the copy. Tap the name at the top → **Rename** → `Prime export`.
3. Scroll to the end. Find the action that opens Prime (**Open URLs** or **Open App**) and tap the **×** on it. Leave everything above it alone.

Now add the "at most once every 2 hours" part. It keeps the time of the last upload in a small file.

**At the very top of the copy**, add these actions with the search field at the bottom and drag them above everything else:

4. **Get File from Folder**. Folder: **Shortcuts**. File path: `prime-last-export.txt`. Tap the arrow and turn **Error If Not Found** off.
5. **If**. Set it to: **File** · **has any value**.
6. Inside that If: **Get Dates from Input**, with **File** as the input.
7. Below it: **Get Time Between Dates**. First date: **Dates**. Second date: **Current Date**. Unit: **Minutes**.
8. Below it: another **If**. Set it to: **Time Between Dates** · **is between** · `-120` and `120`. (The minus is on purpose: iOS can count the time backwards.)
9. Inside this second If: **Stop This Shortcut**.
10. Delete both **Otherwise** rows if they appear. Both **End If** rows stay, and both must be above your old first action.

**At the very end of the copy**, after the upload (**Get Contents of URL**):

11. **Format Date**. Date: **Current Date**. Date format: **ISO 8601**. Turn **Include ISO 8601 Time** on.
12. **Save File**. File: **Formatted Date**. Tap the arrow, turn **Ask Where to Save** off, folder **Shortcuts**, subpath `prime-last-export.txt`, and turn **Overwrite If File Exists** on.
13. Tap **Done**. Run the copy once and allow everything it asks for.

**Check:** run it a second time. It should stop at once without uploading. Then run it again after more than 2 hours: it should upload.

## 3. Run the copy when you open Claude

1. In **Shortcuts**, tap **Automation** at the bottom → **+**.
2. Tap **App**. Next to App tap **Choose**, pick **Claude**, tap **Done**.
3. Tick **Is Opened** and untick **Is Closed**.
4. Pick **Run Immediately**. Turn **Notify When Run** off.
5. Tap **Next**, then pick `Prime export`.

**Check:** delete `prime-last-export.txt` (Files app → iCloud Drive → Shortcuts), open Claude, wait about 20 seconds, then open Prime. Health → Data freshness shows the new time.

## Good to know

- Your iPhone must be unlocked, because Health is locked with it. Opening an app always counts as unlocked.
- A day counts as complete when an export was made after 21:00. Before that, Prime shows its totals (steps, energy, exercise minutes) as partial and leaves them out of averages. Sleep, resting heart rate and HRV always count.
- Each export carries about three nights of sleep, so skipping a day or two loses no night.
