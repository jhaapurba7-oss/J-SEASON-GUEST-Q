(function(root){
  'use strict';
  function capture(item){
    if(!item||item.id==null)throw new TypeError('A menu item with an id is required.');
    const price=Number(item.price);
    if(!Number.isSafeInteger(price)||price<=0)throw new TypeError('A valid integer paisa price is required.');
    return {id:item.id,name:String(item.name||''),price,category:String(item.category||''),item_code:item.item_code||'',uom:item.uom||''};
  }
  function total(cart,snapshots){
    return Object.keys(cart||{}).reduce((sum,id)=>sum+(Number(cart[id])||0)*(Number(snapshots?.[id]?.price)||0),0);
  }
  function changes(cart,snapshots,items){
    const live=new Map((items||[]).map(item=>[String(item.id),item]));
    return Object.keys(cart||{}).filter(id=>(Number(cart[id])||0)>0).map(id=>{
      const old=snapshots?.[id],current=live.get(String(id));
      if(!current||!current.available)return {id,type:'unavailable',old};
      if(!old||Number(old.price)!==Number(current.price)||old.name!==current.name)return {id,type:'changed',old,current};
      return null;
    }).filter(Boolean);
  }
  function restoreMissing(cart,snapshots,items){
    const live=new Map((items||[]).map(item=>[String(item.id),item]));
    for(const id of Object.keys(cart||{}))if((Number(cart[id])||0)>0&&!snapshots[id]){
      const item=live.get(String(id));if(item)snapshots[id]=capture(item);
    }
    return snapshots;
  }
  const api=Object.freeze({capture,total,changes,restoreMissing});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.CART_SNAPSHOT=api;
})(typeof window!=='undefined'?window:globalThis);
