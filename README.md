# Velocity Running App

Run `npm --prefix server run dev` and `npm --prefix client run dev` from the repository root. The API defaults to port 5009. Use the URL printed by Vite and sign in with a coach or athlete account. Run `npm --prefix client test` for dashboard calculation tests.

Dashboard mileage is grouped by scheduled workout day. Weeks run Monday through Sunday in the viewer’s local calendar, and workout dates use UTC calendar keys so their labels stay on the intended day. Planned distance is counted once per eligible athlete assignment. Completed distance, duration, and RPE come from completed logs. Rest days are excluded from completion rates and training totals. Archived workouts remain in historical totals when they have submissions. Team average mileage uses the distinct athletes with eligible assignments during each period, including athletes who have yet to log their workouts.

Coaches can manage training groups inside a team and use group shortcuts to select athletes when assigning a workout. A group membership change affects future roster selections. Previously created assignments retain their recipients. Calendar races come from workouts with the race type.

## Training planner

Sign in as a coach and open **Training Planner** from the sidebar. Select a team and optionally a group or athlete, then use the week or month view to schedule workouts. Drag an unsubmitted workout to another day on desktop, or use **Edit or move** on any device. Cancelled workouts remain available via the status filter. Existing submissions stay attached to their original workout.

Use **Workout templates** to store reusable plans. Use **Mileage targets** to set individual targets for the selected week. Targets are distinct from the distance scheduled across assignments. Open a workout and expand an athlete's assignment to set individualized distance, duration, instructions, pace, or segments.

Use **Duplicate week** to preview sessions, omit workouts, choose recipients, and decide how to handle matching titles and session times. Copies retain their weekday and session time. Matching athletes retain plan overrides. Each copied assignment starts with a clean submission.

The database stores distances in kilometers and durations in seconds. Dates are stored as calendar dates and explicit start times are local wall-clock times. Workout writes and week copies use MongoDB transactions, so use MongoDB Atlas or another MongoDB replica set. Run the automated suites with `npm --prefix server test` and `npm --prefix client test`.
