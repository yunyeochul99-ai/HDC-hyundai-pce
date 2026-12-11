import {useEffect,useRef,useState} from 'react';

type Recognition={
 lang:string;
 onresult:((event:{results:ArrayLike<{0:{transcript:string}}>})=>void)|null;
 onend:(()=>void)|null;
 onerror:(()=>void)|null;
 start:()=>void;
 abort:()=>void;
};

export default function SafetyDictation({label,disabled,onText}:{label:string;disabled:boolean;onText:(text:string)=>void}){
 const instance=useRef<Recognition|null>(null);
 const onTextRef=useRef(onText);
 const [listening,setListening]=useState(false);
 const [message,setMessage]=useState('');
 useEffect(()=>()=>{instance.current?.abort();instance.current=null;},[]);
 useEffect(()=>{onTextRef.current=onText;},[onText]);
 useEffect(()=>{if(disabled)instance.current?.abort();},[disabled]);
 function toggle(){
  if(instance.current){instance.current.abort();return;}
  const browser=window as Window & {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
  const Speech=browser.SpeechRecognition??browser.webkitSpeechRecognition;
  if(!Speech){setMessage('이 브라우저에서는 음성 입력을 지원하지 않습니다.');return;}
  const recognition=new Speech();
  recognition.lang='ko-KR';
  recognition.onresult=event=>{
   if(instance.current!==recognition)return;
   const text=Array.from(event.results,result=>result[0].transcript).join(' ').trim();
   if(text)onTextRef.current(text);
  };
  recognition.onend=()=>{
   if(instance.current!==recognition)return;
   instance.current=null;
   setListening(false);
  };
  recognition.onerror=()=>{
   if(instance.current!==recognition)return;
   instance.current=null;
   setListening(false);
   setMessage('마이크 설정을 확인하고 다시 시도하세요.');
  };
  try{
   instance.current=recognition;
   recognition.start();
   setListening(true);
   setMessage('');
  }catch{
   instance.current=null;
   setMessage('음성 입력을 시작할 수 없습니다.');
  }
 }
 return <div className="safety-dictation">
  <button type="button" className="secondary" aria-label={label+(listening?' 음성 입력 중지':' 음성 입력')} disabled={disabled} onClick={toggle}>
   {listening?'음성 입력 중지':'음성 입력'}
  </button>
  {message&&<small role="status">{message}</small>}
 </div>;
}
