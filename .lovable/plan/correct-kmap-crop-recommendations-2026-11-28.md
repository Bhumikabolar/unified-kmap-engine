# Correct KMap crop recommendations

## Goal
Replace generic-looking crop rankings with recommendations grounded in verified coastal-Karnataka crop evidence and the selected point’s available land, soil, and climate data.

## Work
- Treat official district crop profiles as regional evidence, not village-level truth; do not train or rank with the bundled global CSVs as if they were local.
- Stop missing soil-service data from silently becoming one identical “measured” profile for every point. Use available point-specific readings and clearly mark estimated or insufficient inputs.
- Rebalance crop ranking around established regional crops and real field suitability (especially waterlogging/lowland fit for paddy, and drainage/soil fit for plantation crops); avoid promoting unsuitable generic crops when local evidence is weak.
- Make the results disclose the evidence level and avoid false precision when the available data cannot support a reliable point-level choice.
- Add focused tests for the verified regional crop priorities, disqualifying land/soil conditions, and distinct rankings when inputs differ; run the tests and verify the preview.

## Scope
Keep the current map boundary (Karwar, Ankola, Kumta, Honnavar, and Bhatkal in Uttara Kannada) unless the requested Dakshina Kannada expansion is separately confirmed. The uploaded report is an older Uttara Kannada district plan, not a Dakshina Kannada or village-level dataset.

## Technical details
Update the existing crop scorer and soil-data handling, add a small regional-evidence data module, and update the KMap results panel only as needed for honest confidence/source messaging. No database or credentials are required.
