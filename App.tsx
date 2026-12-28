import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, TextInput, TouchableOpacity, View, I18nManager, Share } from 'react-native';
import * as SQLite from 'expo-sqlite';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';

I18nManager.allowRTL(true);
I18nManager.forceRTL(true);

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
const supabase = URL && ANON ? createClient(URL, ANON) : null;
const dbPromise = SQLite.openDatabaseAsync('tijara-pos.db');
const C = { bg:'#F4F6FA', navy:'#14213D', blue:'#2563EB', green:'#16845B', red:'#D64545', white:'#FFFFFF', muted:'#64748B', line:'#E2E8F0' };

type Product = {id:number; name:string; barcode:string; price:number; qty:number};
type Customer = {id:number; name:string; phone:string; balance:number};
type Sale = {id:number; total:number; paid:number; created_at:string; customer_name:string; items_json:string};

function Btn({title,onPress,color=C.blue}:any){return <TouchableOpacity onPress={onPress} style={{backgroundColor:color,padding:13,borderRadius:12,marginVertical:5,alignItems:'center'}}><Text style={{color:'white',fontWeight:'bold'}}>{title}</Text></TouchableOpacity>}
function Field({value,onChangeText,placeholder,keyboardType='default'}:any){return <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} keyboardType={keyboardType} textAlign="right" style={{backgroundColor:'white',borderWidth:1,borderColor:C.line,borderRadius:10,padding:12,marginVertical:5,color:C.navy}}/>}
function Card({children}:any){return <View style={{backgroundColor:'white',padding:14,borderRadius:14,marginVertical:6,borderWidth:1,borderColor:C.line}}>{children}</View>}
const money=(n:number)=>`${Number(n||0).toFixed(2)} ₪`;

export default function App(){
 const [ready,setReady]=useState(false),[licensed,setLicensed]=useState(false),[license,setLicense]=useState(''),[pin,setPin]=useState(''),[pinInput,setPinInput]=useState('');
 const [tab,setTab]=useState('بيع'),[products,setProducts]=useState<Product[]>([]),[customers,setCustomers]=useState<Customer[]>([]),[sales,setSales]=useState<Sale[]>([]);
 const [name,setName]=useState(''),[barcode,setBarcode]=useState(''),[price,setPrice]=useState(''),[qty,setQty]=useState('1');
 const [customerName,setCustomerName]=useState(''),[phone,setPhone]=useState(''),[cart,setCart]=useState<any[]>([]),[paid,setPaid]=useState(''),[selectedCustomer,setSelectedCustomer]=useState<number|null>(null);
 const [shop,setShop]=useState('متجري'),[notice,setNotice]=useState('');

 async function init(){
  const db=await dbPromise;
  await db.execAsync(`PRAGMA journal_mode = WAL;
   CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,barcode TEXT UNIQUE,price REAL NOT NULL,qty REAL NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,phone TEXT,balance REAL NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY AUTOINCREMENT,total REAL NOT NULL,paid REAL NOT NULL,created_at TEXT NOT NULL,customer_id INTEGER,customer_name TEXT,items_json TEXT NOT NULL,synced INTEGER DEFAULT 0);
   CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);`);
  const p=await db.getAllAsync<Product>('SELECT * FROM products ORDER BY id DESC');
  const c=await db.getAllAsync<Customer>('SELECT * FROM customers ORDER BY id DESC');
  const s=await db.getAllAsync<Sale>('SELECT * FROM sales ORDER BY id DESC');
  setProducts(p);setCustomers(c);setSales(s);
  const l=await AsyncStorage.getItem('tijara_license'); const savedPin=await AsyncStorage.getItem('tijara_pin');
  const savedShop=await AsyncStorage.getItem('tijara_shop');
  setLicensed(!!l);setPin(savedPin||'');setShop(savedShop||'متجري');setReady(true);
 }
 useEffect(()=>{init().catch(e=>Alert.alert('خطأ',String(e)))},[]);
 async function refresh(){const db=await dbPromise;setProducts(await db.getAllAsync<Product>('SELECT * FROM products ORDER BY id DESC'));setCustomers(await db.getAllAsync<Customer>('SELECT * FROM customers ORDER BY id DESC'));setSales(await db.getAllAsync<Sale>('SELECT * FROM sales ORDER BY id DESC'))}
 async function activate(){
  if(!supabase){Alert.alert('إعداد مطلوب','أضف بيانات Supabase في ملف .env أولاً.');return}
  try{
   const device=await AsyncStorage.getItem('tijara_device') || `device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
   await AsyncStorage.setItem('tijara_device',device);
   const {data,error}=await supabase.functions.invoke('verify-license',{body:{license_key:license.trim(),device_id:device}});
   if(error) throw error;
   if(data?.status==='valid'){await AsyncStorage.setItem('tijara_license',license.trim());setLicensed(true);Alert.alert('تم التفعيل','تم ربط الترخيص بهذا الجهاز.')}
   else Alert.alert('تعذر التفعيل',data?.message || `حالة الترخيص: ${data?.status||'invalid'}`);
  }catch(e:any){Alert.alert('تعذر الاتصال',e.message||'تحقق من الإنترنت وإعدادات Supabase.')}
 }
 async function addProduct(){
  if(!name.trim()||!price||Number(price)<=0){Alert.alert('تنبيه','أدخل اسم المنتج وسعراً صحيحاً.');return}
  const db=await dbPromise;
  try{await db.runAsync('INSERT INTO products(name,barcode,price,qty) VALUES(?,?,?,?)',name.trim(),barcode.trim()||null,Number(price),Number(qty)||0);setName('');setBarcode('');setPrice('');setQty('1');await refresh()}
  catch(e:any){Alert.alert('لم تتم الإضافة','قد يكون الباركود مستخدماً من قبل. '+e.message)}
 }
 function addToCart(p:Product){setCart(old=>{const i=old.findIndex(x=>x.id===p.id);if(i>=0){const a=[...old];a[i]={...a[i],count:a[i].count+1};return a}return [...old,{...p,count:1}]})}
 const total=cart.reduce((s,x)=>s+x.price*x.count,0);
 async function checkout(onCredit:boolean){
  if(!cart.length){Alert.alert('السلة فارغة','أضف منتجاً أولاً.');return}
  const pay=onCredit?Math.max(0,Math.min(total,Number(paid)||0)):total;
  if(onCredit&&!selectedCustomer){Alert.alert('اختر عميلاً','البيع بالدين يتطلب تحديد العميل.');return}
  const customer=customers.find(c=>c.id===selectedCustomer);
  const db=await dbPromise;const now=new Date().toISOString();
  await db.runAsync('INSERT INTO sales(total,paid,created_at,customer_id,customer_name,items_json,synced) VALUES(?,?,?,?,?,?,0)',total,pay,now,customer?.id||null,customer?.name||'زبون نقدي',JSON.stringify(cart));
  for(const item of cart) await db.runAsync('UPDATE products SET qty=MAX(0,qty-?) WHERE id=?',item.count,item.id);
  if(onCredit&&customer) await db.runAsync('UPDATE customers SET balance=balance+? WHERE id=?',total-pay,customer.id);
  setCart([]);setPaid('');await refresh();Alert.alert('تم البيع',`الإجمالي ${money(total)}\nالمدفوع ${money(pay)}\nالمتبقي ${money(total-pay)}`);
 }
 async function addCustomer(){if(!customerName.trim())return;const db=await dbPromise;await db.runAsync('INSERT INTO customers(name,phone,balance) VALUES(?,?,0)',customerName.trim(),phone.trim());setCustomerName('');setPhone('');await refresh()}
 async function payDebt(c:Customer){Alert.prompt?.('تسجيل دفعة','أدخل مبلغ الدفعة',async(v)=>{const amount=Number(v||0);if(amount<=0||amount>c.balance)return;const db=await dbPromise;await db.runAsync('UPDATE customers SET balance=MAX(0,balance-?) WHERE id=?',amount,c.id);await refresh()})}
 async function invoice(s:Sale){
  const items=JSON.parse(s.items_json||'[]');
  const rows=items.map((x:any)=>`<tr><td>${x.name}</td><td>${x.count}</td><td>${money(x.price)}</td><td>${money(x.price*x.count)}</td></tr>`).join('');
  const html=`<html dir="rtl"><meta charset="utf-8"><body style="font-family:Arial;padding:24px"><h2>${shop}</h2><h3>فاتورة بيع</h3><p>رقم: ${s.id} | التاريخ: ${new Date(s.created_at).toLocaleString('ar')}</p><p>العميل: ${s.customer_name||'نقدي'}</p><table width="100%" border="1" cellspacing="0" cellpadding="8"><tr><th>المنتج</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr>${rows}</table><h3>الإجمالي: ${money(s.total)}</h3><p>المدفوع: ${money(s.paid)} | المتبقي: ${money(s.total-s.paid)}</p></body></html>`;
  const file=await Print.printToFileAsync({html});if(await Sharing.isAvailableAsync())await Sharing.shareAsync(file.uri);else Alert.alert('تم إنشاء PDF',file.uri);
 }
 async function sync(){
  if(!supabase){Alert.alert('إعداد مطلوب','أضف إعدادات Supabase.');return}
  const key=await AsyncStorage.getItem('tijara_license');if(!key){Alert.alert('غير مفعل','فعّل التطبيق أولاً.');return}
  try{const {data,error}=await supabase.functions.invoke('sync-pos-data',{body:{license_key:key,products,customers,sales}});if(error)throw error;setNotice(data?.message||'اكتملت المزامنة');Alert.alert('المزامنة',data?.message||'تم إرسال البيانات')}
  catch(e:any){Alert.alert('تعذرت المزامنة',e.message||'حاول لاحقاً')}
 }
 if(!ready)return <View style={{flex:1,justifyContent:'center',alignItems:'center',backgroundColor:C.bg}}><Text>جاري تجهيز الكاشير...</Text></View>;
 if(!licensed)return <View style={{flex:1,backgroundColor:C.bg,padding:22,justifyContent:'center'}}><Text style={{fontSize:28,fontWeight:'bold',color:C.navy,textAlign:'center'}}>Tijara POS PRO</Text><Text style={{textAlign:'center',color:C.muted,margin:15}}>أدخل كود التفعيل للبدء</Text><Field value={license} onChangeText={setLicense} placeholder="كود الترخيص"/><Btn title="تفعيل هذا الجهاز" onPress={activate}/><Text style={{color:C.muted,textAlign:'center',fontSize:12}}>يحتاج التفعيل إلى اتصال إنترنت لمرة واحدة.</Text></View>;
 if(pin && pin!==pinInput)return <View style={{flex:1,backgroundColor:C.bg,justifyContent:'center',padding:22}}><Text style={{fontSize:24,textAlign:'center',fontWeight:'bold',color:C.navy}}>أدخل رمز الحماية</Text><Field value={pinInput} onChangeText={setPinInput} placeholder="PIN" keyboardType="number-pad"/><Btn title="دخول" onPress={()=>pinInput!==pin&&Alert.alert('خطأ','رمز PIN غير صحيح')}/></View>;
 const tabs=['بيع','المنتجات','العملاء','التقارير','الإعدادات'];
 return <View style={{flex:1,backgroundColor:C.bg,paddingTop:38}}>
  <View style={{paddingHorizontal:16,paddingBottom:10,flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><View><Text style={{fontSize:22,fontWeight:'bold',color:C.navy}}>Tijara POS</Text><Text style={{color:C.muted,fontSize:12}}>{shop} • يعمل محلياً</Text></View><Text style={{color:C.green,fontWeight:'bold'}}>● جاهز</Text></View>
  <View style={{flexDirection:'row',paddingHorizontal:6}}>{tabs.map(t=><TouchableOpacity key={t} onPress={()=>setTab(t)} style={{flex:1,padding:9,backgroundColor:tab===t?C.navy:'white',borderRadius:9,marginHorizontal:2}}><Text style={{color:tab===t?'white':C.navy,textAlign:'center',fontSize:12,fontWeight:'bold'}}>{t}</Text></TouchableOpacity>)}</View>
  <ScrollView contentContainerStyle={{padding:14,paddingBottom:40}}>
   {tab==='بيع'&&<><Card><Text style={{fontWeight:'bold',fontSize:17,color:C.navy}}>المنتجات المتاحة</Text><Text style={{color:C.muted}}>اضغط على المنتج لإضافته إلى السلة</Text>{products.map(p=><TouchableOpacity key={p.id} onPress={()=>addToCart(p)} style={{padding:10,borderBottomWidth:1,borderColor:C.line,flexDirection:'row',justifyContent:'space-between'}}><Text>{p.name}  {p.barcode?`(${p.barcode})`:''}</Text><Text style={{fontWeight:'bold',color:C.green}}>{money(p.price)}</Text></TouchableOpacity>)}</Card><Card><Text style={{fontWeight:'bold',fontSize:17}}>سلة البيع ({cart.length})</Text>{cart.map(x=><Text key={x.id} style={{padding:4}}>{x.name} × {x.count} = {money(x.price*x.count)}</Text>)}<Text style={{fontSize:20,fontWeight:'bold',color:C.navy,marginVertical:8}}>الإجمالي: {money(total)}</Text><Text style={{fontWeight:'bold'}}>العميل للبيع بالدين</Text>{customers.map(c=><TouchableOpacity key={c.id} onPress={()=>setSelectedCustomer(c.id)} style={{padding:8,backgroundColor:selectedCustomer===c.id?'#DBEAFE':'#F8FAFC',borderRadius:8,marginVertical:2}}><Text>{selectedCustomer===c.id?'✓ ':''}{c.name} — دين {money(c.balance)}</Text></TouchableOpacity>)}<Field value={paid} onChangeText={setPaid} placeholder="المبلغ المدفوع عند البيع بالدين" keyboardType="decimal-pad"/><Btn title="بيع نقدي وإتمام الفاتورة" onPress={()=>checkout(false)} color={C.green}/><Btn title="بيع بالدين" onPress={()=>checkout(true)} color="#B7791F"/></Card><Btn title="مسح باركود بالكاميرا (قريباً: تفعيل بعد إعداد صلاحية الكاميرا)" onPress={()=>Alert.alert('قارئ الباركود','إصدار الهيكل الحالي يدعم إدخال الباركود يدوياً. يمكن إضافة شاشة الكاميرا في مرحلة الدمج التالية.')} color={C.muted}/></>}
   {tab==='المنتجات'&&<><Card><Text style={{fontWeight:'bold',fontSize:18}}>إضافة منتج</Text><Field value={name} onChangeText={setName} placeholder="اسم المنتج"/><Field value={barcode} onChangeText={setBarcode} placeholder="الباركود (اختياري)"/><Field value={price} onChangeText={setPrice} placeholder="سعر البيع" keyboardType="decimal-pad"/><Field value={qty} onChangeText={setQty} placeholder="الكمية" keyboardType="decimal-pad"/><Btn title="حفظ المنتج" onPress={addProduct}/></Card>{products.map(p=><Card key={p.id}><Text style={{fontWeight:'bold'}}>{p.name}</Text><Text>{money(p.price)} • المخزون: {p.qty} • {p.barcode||'بلا باركود'}</Text></Card>)}</>}
   {tab==='العملاء'&&<><Card><Text style={{fontWeight:'bold',fontSize:18}}>إضافة عميل</Text><Field value={customerName} onChangeText={setCustomerName} placeholder="اسم العميل"/><Field value={phone} onChangeText={setPhone} placeholder="رقم الهاتف" keyboardType="phone-pad"/><Btn title="حفظ العميل" onPress={addCustomer}/></Card>{customers.map(c=><Card key={c.id}><Text style={{fontWeight:'bold'}}>{c.name}</Text><Text>{c.phone} • الرصيد المستحق: <Text style={{color:c.balance?C.red:C.green}}>{money(c.balance)}</Text></Text><Btn title="تسجيل دفعة دين" onPress={()=>payDebt(c)} color={C.green}/><Btn title="مشاركة كشف الحساب" onPress={()=>Share.share({message:`كشف حساب ${c.name}\nالرصيد المستحق: ${money(c.balance)}\n${shop}`})} color={C.muted}/></Card>)}</>}
   {tab==='التقارير'&&<><Card><Text style={{fontSize:18,fontWeight:'bold'}}>ملخص المبيعات</Text><Text>عدد الفواتير: {sales.length}</Text><Text>إجمالي المبيعات: {money(sales.reduce((a,s)=>a+s.total,0))}</Text><Text>المبيعات النقدية المحصلة: {money(sales.reduce((a,s)=>a+s.paid,0))}</Text><Text>المبالغ الآجلة: {money(sales.reduce((a,s)=>a+s.total-s.paid,0))}</Text><Text>ديون العملاء الحالية: {money(customers.reduce((a,c)=>a+c.balance,0))}</Text></Card>{sales.map(s=><Card key={s.id}><Text style={{fontWeight:'bold'}}>فاتورة #{s.id} — {s.customer_name}</Text><Text>{new Date(s.created_at).toLocaleString('ar')} • {money(s.total)} • مدفوع {money(s.paid)}</Text><Btn title="إنشاء / مشاركة PDF" onPress={()=>invoice(s)}/></Card>)}</>}
   {tab==='الإعدادات'&&<><Card><Text style={{fontWeight:'bold',fontSize:18}}>إعدادات المحل</Text><Field value={shop} onChangeText={setShop} placeholder="اسم المحل"/><Btn title="حفظ اسم المحل" onPress={async()=>{await AsyncStorage.setItem('tijara_shop',shop);Alert.alert('تم','حُفظ اسم المحل')}}/><Field value={pinInput} onChangeText={setPinInput} placeholder="PIN جديد (4 أرقام أو أكثر)" keyboardType="number-pad"/><Btn title="تعيين رمز الحماية" onPress={async()=>{if(pinInput.length<4){Alert.alert('تنبيه','الرمز يجب أن يكون 4 أرقام على الأقل');return}await AsyncStorage.setItem('tijara_pin',pinInput);setPin(pinInput);setPinInput('');Alert.alert('تم','تم حفظ رمز الحماية')}} color={C.navy}/><Btn title="مزامنة البيانات السحابية" onPress={sync}/><Text style={{color:C.muted,fontSize:12}}>{notice}</Text><Text style={{color:C.muted,fontSize:12,marginTop:8}}>البيانات تحفظ على الجهاز باستخدام SQLite. لا تحذف بيانات التطبيق قبل تصدير نسخة احتياطية.</Text></Card></>}
  </ScrollView>
 </View>
}
