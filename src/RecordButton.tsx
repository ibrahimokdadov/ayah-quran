import { Mic } from 'lucide-react';
import './RecordButton.css';
export default function RecordButton({onClick,disabled,label='Start listening'}:{onClick:()=>void;disabled?:boolean;label?:string}) {
  return <div className="record-start"><button type="button" aria-label={label} disabled={disabled} onClick={onClick}><Mic size={28} aria-hidden="true"/></button><span aria-hidden="true">{label}</span></div>;
}
