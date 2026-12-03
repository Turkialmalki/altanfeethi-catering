# Knowledge base findings used in this build (read 4 Dec 2026)

Source: Altanfeethi_KnowledgeBase (business wiki 9.4 lounge catering, 16.2 notification catalogue) and Altanfeethi_API (CateringGuestController, WaiterRequestController, FoodicsModels).

## App messages reused verbatim
| Id | Arabic | English |
|---|---|---|
| NTF-ADD-15 | عذرًا، يجب ان تكون في الصالة للطلب | Sorry, You must be in the Terminal to order |
| NTF-ADD-16 | لم يتم التعرف على الطاولة. يرجى المحاولة مرة أخرى أو التواصل مع مدير الصالة. | Table not recognized. Please try again or reach the terminal manager. |
| NTF-ADD-17 | الرجاء مسح الرمز الصحيح | Please use a correct QR code |
| NTF-ADD-18 | لم نتمكن من تحميل القائمة. يرجى المحاولة مرة أخرى. | We couldn't load the menu. Please try again. |
| NTF-ADD-19 | لم نتمكن من تحميل هذا الطلب. يرجى المحاولة مرة أخرى. | We couldn't load this order. Please try again. |
| NTF-ADD-21 | يرجى إزالة الأطباق غير المتوفرة لإتمام طلبك. | Remove the unavailable items to place your order. |
| NTF-ADD-22 | أنت الآن تطلب لـ {table}. | You're now ordering for {table}. |
| NTF-ADD-23 | تحديث بشأن طلب الطعام الخاص بك · طلبك قيد التنفيذ. | Update on your food order · Your order is in progress. |
| NTF-ADD-24 | تحديث بشأن طلب الطعام الخاص بك · لقد تم إلغاء طلبك. | Update on your food order · Your order has been cancelled. |
| NTF-ADD-33 | تم تقديم الطلب بنجاح | Order placed successfully |

## Journey details reused
- Meal-type filter (Breakfast, Lunch, Dinner, Drinks, Desserts); each dish shows preparation time, price, calories and rating.
- "Scan QR instead" when NFC cannot be read; the table and lounge stay visible during the session.
- Reorder in one step (reorder preview flags unavailable items); rate a completed order (score + feedback).
- Call a waiter message: "Please wait a few minutes and a waiter will be there for you."
- Kitchen connection failures: automatic retry up to 3 times, then a clear message; the cart is kept.

## API contract kept (responses stay the same)
- REST `api/cateringGuest/identify` → `CateringGuestIdentifyResult { SelectionRequired, Token, ExpiresInSeconds, Guest, Matches[] }`; `selectGuest` with ContactId. `skip` is removed by the story.
- REST `api/waiterRequest/active` → `WaiterRequestTracker { WaiterRequestId, RequestNumber, Status, StatusKey, StatusName, StatusNameAr, CanCancel, CreatedOn, Stages[] }`; statuses Pending=1, OnTheWay=961110000, Completed=2, Canceled=961110001.
- GraphQL CateringTools DTOs: `CateringSessionDTO`, `CategoryDTO`, `FoodItemDTO` (PreparationTime, Calories, Tags, Rating, Modifiers/Options), `FoodOrder` → `FoodOrderResultDTO { BookingId, RefNum }`, `FoodBookingDTO` (Stage Pending=1, Preparing=2, Completed=3; Rating), `ReorderPreviewDTO { HasUnavailableItems, Items[IsAvailable] }`.
