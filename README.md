# Velocity Running App

Run `npm --prefix server run dev` and `npm --prefix client run dev` from the repository root. The API defaults to port 5009. Use the URL printed by Vite and sign in with a coach or athlete account. Run `npm --prefix client test` for dashboard calculation tests.

Dashboard mileage is grouped by scheduled workout day. Weeks run Monday through Sunday in the viewer’s local calendar, and workout dates use UTC calendar keys so their labels stay on the intended day. Planned distance is counted once per eligible athlete assignment. Completed distance, duration, and RPE come from completed logs. Rest days are excluded from completion rates and training totals. Archived workouts remain in historical totals when they have submissions. Team average mileage uses the distinct athletes with eligible assignments during each period, including athletes who have yet to log their workouts.

Coaches can manage training groups inside a team and use group shortcuts to select athletes when assigning a workout. A group membership change affects future roster selections. Previously created assignments retain their recipients. Calendar races come from workouts with the race type.
