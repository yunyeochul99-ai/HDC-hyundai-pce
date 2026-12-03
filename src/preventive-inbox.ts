import {readableError,supabase} from './backend';

export type PreventiveTask={
  id:string; equipment_id:string; equipment_name:string; title:string;
  kind:'special'|'일일'|'주간'|'월간'; due_on:string; reason:string;
  items:{name:string;criteria:string}[]; requested_name:string|null;
  completed_at:string|null; inspection_id:string|null; blocked:boolean;
};
export type PreventiveInboxData={allowed:false}|{
  allowed:true; date:string; run_confirmed:boolean; workday:boolean; tasks:PreventiveTask[]; unready:{id:string;title:string;cycle:string}[];
};
async function call<T>(name:string,args?:Record<string,unknown>):Promise<T>{
  const {data,error}=await supabase.rpc(name,args);
  if(error)throw Error(readableError(error));
  return data as T;
}
export const fetchPreventiveInbox=()=>call<PreventiveInboxData>('hdc_v2_preventive_inbox');
export const addSpecialPreventive=(id:string,equipment:string,reason:string,criterion:string)=>
  call<string>('hdc_v2_add_special_preventive',{p_id:id,p_equipment:equipment,p_reason:reason,p_criterion:criterion});
export const finishPreventiveInbox=(task:string,record:unknown)=>
  call<unknown>('hdc_v2_finish_preventive_inbox',{p_task:task,p_record:record});
