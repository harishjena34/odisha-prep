interface Session { key:string; amount:number; order:string }
interface Proof { razorpay_payment_id:string; razorpay_order_id:string; razorpay_signature:string }
type Checkout = new(options:Record<string,unknown>)=>{open():void};
const sdk=()=> (window as Window & {Razorpay?:Checkout}).Razorpay;

export async function openTest(session:Session):Promise<Proof|null>{
  if(!/^rzp_test_[a-zA-Z0-9]+$/.test(session.key) || !/^order_[a-zA-Z0-9]+$/.test(session.order)
    || !Number.isSafeInteger(session.amount) || session.amount<=0)throw Error();
  if(!sdk())await new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://checkout.razorpay.com/v1/checkout.js';
    const timer=setTimeout(()=>{script.remove();reject(Error())},15000);
    script.onload=()=>{clearTimeout(timer);resolve()};
    script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error())};
    document.head.appendChild(script);
  });
  const Razorpay=sdk();
  if(!Razorpay)throw Error();
  return new Promise<Proof|null>(resolve=>{
    new Razorpay({
      key:session.key, amount:session.amount, currency:'INR', order_id:session.order,
      name:'UtkalMock', description:'Test only · No real payment',
      handler:(proof:Proof)=>resolve(proof), modal:{ondismiss:()=>resolve(null)}
    }).open();
  });
}
