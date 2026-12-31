# Vendor app: pull to refresh, permissions, order screen

- Pull down to refresh: `FlowScaffold(onRefresh:)` and `RefreshList` in `apps/vendor/lib/core/widgets/widgets.dart`. A failed refresh shows the server's message in a toast. Rates will not refresh over unsaved price edits (asks to save first). Forms and the weigh screen are not refreshable on purpose.
- Permissions screen (`features/permissions/`): location, notifications, camera. Shown once on first Home (`ts_vendor_perms_seen`), reopen from Account. CAMERA added to the manifest; `permission_handler` added.
- Order screen: coupon bonus (PR 30 `bonusPaise`/`bonusCode`) is shown once weighed and added to the amount the vendor pays; before weighing the vendor is told a coupon is on the order. Call and Navigate are two large buttons; a step bar replaces the step list. Buttons are 56 px high.
- The match radius is no longer hard-coded as 5 km in vendor texts: `/v1/vendor/meta` returns `radiusKm`.
- No migration. Needs backend deploy (meta) and a new vendor app build.
