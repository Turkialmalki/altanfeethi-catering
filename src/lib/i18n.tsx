import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type Lang = 'ar' | 'en'

const dict = {
  app_name: ['التنفيذي', 'Altanfeethi'],
  app_tag: ['منظومة الضيافة والتموين', 'Hospitality & Catering Suite'],
  // auth
  sign_in: ['تسجيل الدخول', 'Sign in'], sign_out: ['تسجيل الخروج', 'Sign out'], sign_up: ['إنشاء حساب', 'Create account'],
  email: ['البريد الإلكتروني', 'Email'], password: ['كلمة المرور', 'Password'], full_name: ['الاسم الكامل', 'Full name'], phone: ['الجوال', 'Phone'],
  demo_accounts: ['حسابات العرض التجريبي', 'Demo accounts'], demo_hint: ['اضغط على أي دور للدخول مباشرة', 'Tap any role to sign in instantly'],
  welcome_back: ['أهلاً بعودتك', 'Welcome back'], login_sub: ['الفارق في كل ضيافة', 'The difference in every hospitality'],
  no_account: ['ليس لديك حساب؟', "Don't have an account?"], have_account: ['لديك حساب؟', 'Already have an account?'],
  send_po: ['إرسال للمورد', 'Send to supplier'],
  choose_portal: ['اختر منصتك — كل فريق له بوابته وحسابه الخاص', 'Choose your platform — every team has its own portal and account'],
  all_portals: ['كل البوابات', 'All portals'], wrong_portal: ['هذا الحساب لا يتبع هذه البوابة. استخدم', 'This account belongs to another portal. Use'],
  check_email: ['تحقق من بريدك لتفعيل الحساب', 'Check your email to confirm your account'],
  err_out_of_stock: ['الكمية المتوفرة في المخزون لا تكفي', 'Not enough stock for this order'],
  left: ['متبقٍ', 'left'], sold_out: ['نفدت الكمية', 'Sold out'], nav_stock_live: ['المخزون المباشر', 'Live stock'],
  live_stock_title: ['لوحة المخزون المباشرة', 'Live stock board'], live_stock_sub: ['كل طلب يخصم من المخزون لحظياً حسب الوصفات', 'Every order deducts stock instantly from recipes'],
  live_feed: ['آخر الحركات — مباشر', 'Live movements'], tracked_items: ['أصناف تحت المراقبة', 'Watched items'],
  consumed_today: ['استهلاك اليوم', 'Consumed today'], moves_today: ['حركات اليوم', 'Movements today'], value_out_today: ['تكلفة المستهلك اليوم', 'Cost consumed today'],
  by_hour: ['الاستهلاك حسب الساعة', 'Consumption by hour'], portal: ['البوابة', 'Portal'],
  // roles
  role_admin: ['مدير النظام', 'Administrator'], role_manager: ['مدير العمليات', 'Operations manager'], role_chef: ['الشيف', 'Chef'],
  role_waiter: ['النادل', 'Waiter'], role_staff: ['الموظف', 'Staff'], role_storekeeper: ['أمين المستودع', 'Storekeeper'], role_customer: ['العميل', 'Customer'],
  // nav
  nav_dashboard: ['لوحة التحكم', 'Dashboard'], nav_orders: ['الطلبات', 'Orders'], nav_kds: ['شاشة المطبخ', 'Kitchen display'],
  nav_menu: ['القائمة والوصفات', 'Menu & recipes'], nav_packages: ['الباقات', 'Packages'], nav_events: ['المناسبات', 'Events'],
  nav_invoices: ['الفواتير', 'Invoices'], nav_clients: ['العملاء', 'Clients'], nav_inventory: ['المخزون', 'Inventory'],
  nav_purchasing: ['المشتريات', 'Purchasing'], nav_staff: ['فريق العمل', 'Team'], nav_settings: ['الإعدادات', 'Settings'],
  nav_waiter: ['تطبيق النادل', 'Waiter app'], nav_customer: ['تطبيق العميل', 'Customer app'], nav_staffapp: ['تطبيق الموظف', 'Staff app'],
  grp_ops: ['العمليات', 'Operations'], grp_sales: ['المبيعات', 'Sales'], grp_stock: ['المخزون والمشتريات', 'Stock & purchasing'], grp_team: ['الفريق', 'Team'], grp_apps: ['التطبيقات', 'Apps'],
  // common
  save: ['حفظ', 'Save'], cancel: ['إلغاء', 'Cancel'], add: ['إضافة', 'Add'], edit: ['تعديل', 'Edit'], delete: ['حذف', 'Delete'], close: ['إغلاق', 'Close'],
  search: ['بحث...', 'Search...'], all: ['الكل', 'All'], total: ['الإجمالي', 'Total'], subtotal: ['المجموع الفرعي', 'Subtotal'], vat: ['ضريبة القيمة المضافة 15٪', 'VAT 15%'],
  discount: ['الخصم', 'Discount'], qty: ['الكمية', 'Qty'], price: ['السعر', 'Price'], status: ['الحالة', 'Status'], date: ['التاريخ', 'Date'], notes: ['ملاحظات', 'Notes'],
  name: ['الاسم', 'Name'], name_ar: ['الاسم بالعربية', 'Arabic name'], name_en: ['الاسم بالإنجليزية', 'English name'], actions: ['إجراءات', 'Actions'],
  view: ['عرض', 'View'], print: ['طباعة', 'Print'], confirm: ['تأكيد', 'Confirm'], loading: ['جارٍ التحميل...', 'Loading...'], empty: ['لا توجد بيانات', 'Nothing here yet'],
  saved: ['تم الحفظ', 'Saved'], done: ['تم', 'Done'], sar: ['ر.س', 'SAR'], guests: ['ضيف', 'guests'], minutes: ['د', 'min'], back: ['رجوع', 'Back'],
  yes: ['نعم', 'Yes'], no: ['لا', 'No'], today: ['اليوم', 'Today'], unit: ['الوحدة', 'Unit'], category: ['التصنيف', 'Category'], open: ['فتح', 'Open'],
  language: ['English', 'العربية'], notifications: ['الإشعارات', 'Notifications'], mark_all_read: ['تحديد الكل كمقروء', 'Mark all read'], no_notifications: ['لا توجد إشعارات', 'No notifications'],
  offline: ['غير متصل — سيتم مزامنة الطلبات تلقائياً', 'Offline — orders will sync automatically'], pending_sync: ['بانتظار المزامنة', 'Pending sync'], synced: ['تمت المزامنة', 'Synced'],
  // statuses
  st_pending: ['بانتظار القبول', 'Awaiting acceptance'], st_confirmed: ['جديد', 'New'], st_preparing: ['قيد التحضير', 'Preparing'], st_ready: ['جاهز', 'Ready'],
  st_served: ['تم التقديم', 'Served'], st_completed: ['مكتمل', 'Completed'], st_cancelled: ['ملغي', 'Cancelled'], st_new: ['جديد', 'New'],
  ev_inquiry: ['استفسار', 'Inquiry'], ev_quoted: ['تم التسعير', 'Quoted'], ev_confirmed: ['مؤكدة', 'Confirmed'], ev_in_progress: ['جارية', 'In progress'], ev_completed: ['منتهية', 'Completed'], ev_cancelled: ['ملغاة', 'Cancelled'], ev_lost: ['مفقودة', 'Lost'],
  q_draft: ['مسودة', 'Draft'], q_sent: ['مرسل', 'Sent'], q_accepted: ['مقبول', 'Accepted'], q_rejected: ['مرفوض', 'Rejected'], q_expired: ['منتهي', 'Expired'],
  inv_draft: ['مسودة', 'Draft'], inv_issued: ['صادرة', 'Issued'], inv_partially_paid: ['مدفوعة جزئياً', 'Partially paid'], inv_paid: ['مدفوعة', 'Paid'], inv_void: ['ملغاة', 'Void'],
  po_draft: ['مسودة', 'Draft'], po_sent: ['مرسل للمورد', 'Sent'], po_partially_received: ['مستلم جزئياً', 'Partially received'], po_received: ['مستلم', 'Received'], po_cancelled: ['ملغي', 'Cancelled'],
  ot_dine_in: ['داخلي', 'Dine-in'], ot_pickup: ['استلام', 'Pickup'], ot_delivery: ['توصيل', 'Delivery'], ot_event: ['مناسبة', 'Event'],
  ch_waiter: ['نادل', 'Waiter'], ch_customer: ['تطبيق العميل', 'Customer app'], ch_admin: ['الإدارة', 'Admin'],
  station_hot: ['الساخن', 'Hot'], station_cold: ['البارد', 'Cold'], station_grill: ['المشويات', 'Grill'], station_pastry: ['الحلويات', 'Pastry'], station_drinks: ['المشروبات', 'Drinks'],
  // dashboard
  d_orders_today: ['طلبات اليوم', 'Orders today'], d_revenue_today: ['مبيعات اليوم', 'Revenue today'], d_revenue_month: ['فواتير الشهر', 'Invoiced this month'],
  d_outstanding: ['مستحقات غير محصلة', 'Outstanding'], d_active_kitchen: ['في المطبخ الآن', 'In kitchen now'], d_avg_prep: ['متوسط التحضير', 'Avg prep time'],
  d_events_week: ['مناسبات هذا الأسبوع', 'Events this week'], d_inquiries: ['استفسارات جديدة', 'New inquiries'], d_low_stock: ['أصناف منخفضة', 'Low-stock items'],
  d_stock_value: ['قيمة المخزون', 'Stock value'], d_waste: ['هدر الشهر', 'Waste this month'], d_conversion: ['تحويل العروض', 'Quote conversion'],
  d_revenue_14: ['المبيعات — آخر 14 يوماً', 'Revenue — last 14 days'], d_top_items: ['الأكثر طلباً', 'Top sellers'], d_upcoming: ['المناسبات القادمة', 'Upcoming events'],
  d_live_orders: ['الطلبات الحية', 'Live orders'], greeting: ['مرحباً', 'Hello'],
  // orders / kds
  kds_title: ['شاشة المطبخ', 'Kitchen Display'], kds_new: ['جديدة', 'New'], kds_preparing: ['قيد التحضير', 'Preparing'], kds_ready: ['جاهزة', 'Ready'],
  kds_start: ['ابدأ', 'Start'], kds_bump: ['جاهز ✓', 'Bump ✓'], kds_recall: ['استرجاع', 'Recall'], kds_accept: ['قبول', 'Accept'], kds_reject: ['رفض', 'Reject'],
  kds_all_day: ['إجمالي الأصناف', 'All-day count'], kds_pending: ['طلبات العملاء بانتظار القبول', 'Customer orders awaiting acceptance'], kds_sound: ['الصوت', 'Sound'],
  kds_station: ['المحطة', 'Station'], kds_empty: ['لا توجد طلبات — المطبخ هادئ', 'No tickets — kitchen is calm'], fullscreen: ['ملء الشاشة', 'Fullscreen'],
  order: ['طلب', 'Order'], orders: ['الطلبات', 'Orders'], table: ['الطاولة', 'Table'], channel: ['القناة', 'Channel'], type: ['النوع', 'Type'], items: ['الأصناف', 'Items'],
  new_order: ['طلب جديد', 'New order'], send_kitchen: ['إرسال للمطبخ', 'Send to kitchen'], mark_served: ['تم التقديم', 'Mark served'], create_invoice: ['إصدار فاتورة', 'Create invoice'],
  cancel_order: ['إلغاء الطلب', 'Cancel order'], order_sent: ['تم إرسال الطلب للمطبخ', 'Order sent to kitchen'], my_orders: ['طلباتي', 'My orders'], live: ['مباشر', 'Live'],
  // menu
  menu: ['القائمة', 'Menu'], item: ['الصنف', 'Item'], add_item: ['إضافة صنف', 'Add item'], available: ['متاح', 'Available'], unavailable: ['غير متاح', 'Unavailable'],
  station: ['المحطة', 'Station'], prep_time: ['وقت التحضير', 'Prep time'], allergens: ['مسببات الحساسية', 'Allergens'], recipe: ['الوصفة', 'Recipe'],
  cost_portion: ['تكلفة الحصة', 'Cost / portion'], food_cost: ['نسبة التكلفة', 'Food cost %'], margin: ['هامش الربح', 'Margin'], ingredient: ['المكون', 'Ingredient'],
  per_portion: ['لكل حصة', 'per portion'], add_ingredient: ['إضافة مكون', 'Add ingredient'], modifiers: ['الإضافات', 'Modifiers'], description: ['الوصف', 'Description'],
  per_person: ['للشخص', 'per person'], min_guests: ['الحد الأدنى للضيوف', 'Min guests'], package: ['الباقة', 'Package'], includes: ['تشمل', 'Includes'],
  // events
  event: ['المناسبة', 'Event'], events: ['المناسبات', 'Events'], new_event: ['مناسبة جديدة', 'New event'], client: ['العميل', 'Client'], venue: ['الموقع', 'Venue'],
  starts_at: ['الموعد', 'Date & time'], service_style: ['أسلوب الخدمة', 'Service style'], pipeline: ['مسار المبيعات', 'Pipeline'], calendar: ['التقويم', 'Calendar'],
  quote: ['عرض السعر', 'Quote'], create_quote: ['إنشاء عرض سعر', 'Create quote'], send_quote: ['إرسال للعميل', 'Send to client'], accept_quote: ['قبول العرض وإصدار فاتورة', 'Accept & invoice'],
  requirements: ['احتياج المكونات', 'Ingredient requirements'], required: ['المطلوب', 'Required'], on_hand: ['المتوفر', 'On hand'], shortage: ['العجز', 'Shortage'],
  create_po_shortage: ['إنشاء طلب شراء للعجز', 'Create PO for shortages'], assigned_staff: ['الطاقم المكلف', 'Assigned staff'], beo: ['أمر تشغيل المناسبة (BEO)', 'Banquet Event Order'],
  est_cost: ['التكلفة التقديرية', 'Est. cost'], request_event: ['طلب مناسبة', 'Request an event'], event_requested: ['تم إرسال طلبك — سنتواصل معك قريباً', 'Request sent — we will contact you shortly'],
  // invoices
  invoice: ['فاتورة', 'Invoice'], invoices: ['الفواتير', 'Invoices'], tax_invoice: ['فاتورة ضريبية مبسطة', 'Simplified Tax Invoice'], paid: ['المدفوع', 'Paid'], balance: ['المتبقي', 'Balance'],
  record_payment: ['تسجيل دفعة', 'Record payment'], amount: ['المبلغ', 'Amount'], method: ['طريقة الدفع', 'Method'], due_date: ['تاريخ الاستحقاق', 'Due date'],
  vat_no: ['الرقم الضريبي', 'VAT No.'], cr_no: ['السجل التجاري', 'CR No.'], zatca_note: ['رمز QR متوافق مع متطلبات هيئة الزكاة (المرحلة الأولى) — نموذج تجريبي', 'ZATCA Phase-1 QR (TLV) — POC, not certified Fatoora'],
  // inventory
  inventory: ['المخزون', 'Inventory'], stock_items: ['الأصناف', 'Items'], movements: ['حركة المخزون', 'Movements'], purchase_orders: ['أوامر الشراء', 'Purchase orders'],
  stock_counts: ['الجرد', 'Stock counts'], suppliers: ['الموردون', 'Suppliers'], sku: ['الرمز', 'SKU'], reorder_level: ['حد إعادة الطلب', 'Reorder level'], par_level: ['المستوى الأمثل', 'Par level'],
  unit_cost: ['تكلفة الوحدة', 'Unit cost'], stock_value: ['قيمة المخزون', 'Stock value'], supplier: ['المورد', 'Supplier'], location: ['الموقع', 'Location'],
  s_ok: ['متوفر', 'In stock'], s_low: ['منخفض', 'Low'], s_out: ['نفد', 'Out'], receive: ['استلام', 'Receive'], adjust: ['تسوية', 'Adjust'], record_waste: ['تسجيل هدر', 'Record waste'],
  mv_purchase: ['توريد', 'Purchase'], mv_consumption: ['استهلاك', 'Consumption'], mv_waste: ['هدر', 'Waste'], mv_adjustment: ['تسوية', 'Adjustment'],
  mv_transfer_in: ['تحويل وارد', 'Transfer in'], mv_transfer_out: ['تحويل صادر', 'Transfer out'], mv_return: ['مرتجع للمورد', 'Return to supplier'],
  auto_reorder: ['إعادة طلب تلقائي', 'Auto-reorder'], auto_reorder_done: ['تم إنشاء أوامر شراء', 'Purchase orders created'], new_po: ['أمر شراء جديد', 'New PO'],
  expected: ['المتوقع', 'Expected'], counted: ['المعدود', 'Counted'], variance: ['الفرق', 'Variance'], start_count: ['بدء جرد', 'Start count'], apply_count: ['اعتماد الجرد', 'Apply count'],
  batch: ['رقم التشغيلة', 'Batch'], expiry: ['تاريخ الانتهاء', 'Expiry'], received: ['المستلم', 'Received'], new_item: ['صنف جديد', 'New item'], reason: ['السبب', 'Reason'],
  movement_type: ['نوع الحركة', 'Movement type'], add_line: ['إضافة سطر', 'Add line'], cat_meat: ['لحوم', 'Meat'], cat_poultry: ['دواجن', 'Poultry'], cat_seafood: ['مأكولات بحرية', 'Seafood'],
  cat_produce: ['خضار وفواكه', 'Produce'], cat_dairy: ['ألبان', 'Dairy'], cat_dry: ['مواد جافة', 'Dry goods'], cat_spices: ['بهارات', 'Spices'], cat_beverages: ['مشروبات', 'Beverages'],
  cat_packaging: ['تغليف', 'Packaging'], cat_disposables: ['مستهلكات', 'Disposables'],
  // staff
  team: ['فريق العمل', 'Team'], schedule: ['جدول الورديات', 'Schedule'], timesheets: ['سجل الحضور', 'Timesheets'], tasks: ['المهام', 'Tasks'], announcements: ['الإعلانات', 'Announcements'],
  shift: ['وردية', 'Shift'], open_shifts: ['ورديات متاحة', 'Open shifts'], claim: ['حجز الوردية', 'Claim shift'], my_shifts: ['وردياتي', 'My shifts'], clock_in: ['تسجيل حضور', 'Clock in'],
  clock_out: ['تسجيل انصراف', 'Clock out'], clocked_in_since: ['حاضر منذ', 'Clocked in since'], approve: ['اعتماد', 'Approve'], approved: ['معتمد', 'Approved'], hours: ['ساعات', 'Hours'],
  new_announcement: ['إعلان جديد', 'New announcement'], publish: ['نشر', 'Publish'], read_by: ['قرأه', 'Read by'], new_task: ['مهمة جديدة', 'New task'], assignee: ['المكلف', 'Assignee'],
  due: ['الاستحقاق', 'Due'], checklist: ['قائمة التحقق', 'Checklist'], todo: ['للتنفيذ', 'To do'], in_progress: ['قيد التنفيذ', 'In progress'], task_done: ['منجزة', 'Done'],
  add_shift: ['إضافة وردية', 'Add shift'], unassigned: ['غير مسندة', 'Unassigned'], location_captured: ['تم تسجيل الموقع', 'Location captured'], role: ['الدور', 'Role'], staff_member: ['الموظف', 'Staff member'],
  // customer
  cart: ['السلة', 'Cart'], add_to_cart: ['أضف للسلة', 'Add to cart'], checkout: ['إتمام الطلب', 'Place order'], your_cart_empty: ['السلة فارغة', 'Your cart is empty'],
  order_placed: ['تم استلام طلبك', 'Order received'], track: ['تتبع', 'Track'], home: ['الرئيسية', 'Home'], account: ['حسابي', 'Account'], featured: ['الأكثر تميزاً', 'Signature dishes'],
  packages_title: ['باقات المناسبات', 'Event packages'], my_events: ['مناسباتي', 'My events'], my_invoices: ['فواتيري', 'My invoices'], hero_title: ['الفارق في كل ضيافة', 'The difference in every hospitality'],
  hero_sub: ['ضيافة فاخرة للمراسم والمناسبات والوفود', 'Premium hospitality for ceremonies, events & delegations'], order_type: ['نوع الطلب', 'Order type'], address: ['العنوان', 'Address'],
  accept_quote_client: ['قبول العرض', 'Accept quote'], quote_accepted: ['تم قبول العرض', 'Quote accepted'], reorder: ['إعادة الطلب', 'Reorder'],
  // settings
  company: ['المنشأة', 'Company'], brand: ['الهوية البصرية', 'Brand'], users: ['المستخدمون', 'Users'], design_system: ['نظام التصميم', 'Design system'],
  // errors
  err_not_allowed: ['ليست لديك صلاحية لهذا الإجراء', 'You are not allowed to do that'], err_transition: ['لا يمكن تغيير الحالة بهذا الشكل', 'That status change is not allowed'],
  err_unavailable: ['أحد الأصناف غير متاح حالياً', 'An item is currently unavailable'], err_clocked_in: ['أنت مسجل حضور بالفعل', 'You are already clocked in'],
  err_not_clocked_in: ['لست مسجل حضور', 'You are not clocked in'], err_shift_conflict: ['تتعارض مع وردية أخرى لديك', 'Conflicts with another of your shifts'], err_login: ['بيانات الدخول غير صحيحة', 'Invalid email or password'],
} as const

export type TKey = keyof typeof dict

type Ctx = { lang: Lang; dir: 'rtl' | 'ltr'; setLang: (l: Lang) => void; t: (k: TKey | string) => string; pick: (row: any, field: string) => string }
const I18nCtx = createContext<Ctx>(null as unknown as Ctx)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try { return (localStorage.getItem('lang') as Lang) || 'ar' } catch { return 'ar' }
  })
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = dir
  }, [lang, dir])
  const value = useMemo<Ctx>(() => ({
    lang, dir,
    setLang: (l) => { setLangState(l); try { localStorage.setItem('lang', l) } catch { /* ignore */ } },
    t: (k) => { const e = (dict as Record<string, readonly [string, string]>)[k]; return e ? e[lang === 'ar' ? 0 : 1] : k },
    pick: (row, field) => (row ? (row[`${field}_${lang}`] ?? row[`${field}_ar`] ?? row[field] ?? '') : ''),
  }), [lang, dir])
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>
}
export const useI18n = () => useContext(I18nCtx)
