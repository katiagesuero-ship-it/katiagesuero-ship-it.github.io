// Dipendenti virtuali nel Campus: personaggi chibi originali (chibi-character.js).
// Regola invariata: l'animazione di lavoro alla postazione richiede stato executing_real ED evidenza verificata;
// gli altri momenti (caffè, chiacchiere, passeggiate) sono vita d'ufficio simulata e dichiarata tale.
import * as THREE from 'three';
import { createChibi, TEAM_LOOKS } from './chibi-character.js';
import { BOSS_SEAT, OFFICE_SPOTS } from './office-layout.js';

export const AMBIENT_STATES=Object.freeze(['walking','coffee','conversation','dining','smoking_area','recreation','library','resting','waiting']);
export const WORK_STATES=Object.freeze(['powered_off','available','simulated_break','assigned','moving_to_workstation','awaiting_start','executing_real','awaiting_information','meeting','review','awaiting_approval','completed','error_blocked']);
export function mayAnimateWork(profile){return profile.operationalState==='executing_real'&&profile.verifiedEvidence===true}

const WORKSTATIONS=[[-18,0,-10],[-8,0,-10],[2,0,-10],[12,0,-10],[22,0,-10],[-23,0,9],[-13,0,9],[-3,0,9],[7,0,9],[17,0,9],[26,0,9],[-18,0,15],[-7,0,15],[5,0,15],[16,0,15],[26,0,15]];
// punti di vita d'ufficio, solo in zone comuni: sala ristoro, bordi del Forum, reception, fondo del corridoio est.
// Mai dentro un ufficio (prima Oliver finiva nell'Ufficio Boss, Maya dal Coordinatore AI, altri in Sicurezza, Formazione e QA).
// Ogni punto, con gli scostamenti dei due colleghi che lo condividono, è libero per le stesse collisioni dei percorsi.
const SOCIAL={coffee:new THREE.Vector3(1.6,0,-7.4),conversation:new THREE.Vector3(.4,0,-4.6),dining:new THREE.Vector3(5.6,0,-6.1),walking:new THREE.Vector3(-3.5,0,-1.5),smoking_area:new THREE.Vector3(27,0,0),recreation:new THREE.Vector3(-.5,0,-.5),library:new THREE.Vector3(-12.5,0,-3.5),resting:new THREE.Vector3(-6.5,0,-7.5),waiting:new THREE.Vector3(-24.5,0,-12.5)};
const STATE_COLORS={executing_real:0x20a464,awaiting_information:0xffc83d,awaiting_approval:0xffc83d,awaiting_start:0xffc83d,assigned:0xffc83d,moving_to_workstation:0xffc83d,review:0xffc83d,simulated_break:0x2448d8,meeting:0x7955d9,error_blocked:0xff7048};
const AMBIENT_POSE={coffee:'coffee',dining:'coffee',conversation:'talk',recreation:'talk',smoking_area:'idle',library:'idle',resting:'idle',waiting:'idle',walking:'idle'};
const LABEL_DISTANCE=13;
// durante la vista ravvicinata del maxischermo spariscono cartellini e indicatori (non coprono lo schermo)
let quiet=false;window.addEventListener('facility-screen-view',e=>{quiet=!!e.detail?.active});
// posti per le convocazioni nell'Ufficio Boss (di fronte al Boss, office-layout.js) e per le riunioni nel Forum
const FORUM_SEATS=[...[-9.8,-8.6,-7.4,-6.2].map(x=>[x,-1.8,Math.PI]),...[-9.8,-8.6,-7.4,-6.2].map(x=>[x,-4.2,0])];   // i cartellini dei nomi compaiono solo da vicino

export class VirtualEmployeeSystem{
  constructor(records=[]){
    this.object=new THREE.Group();this.object.name='VIRTUAL_EMPLOYEES';this.avatars=[];this.selectables=[];
    records.forEach((record,index)=>{const avatar=new EmployeeAvatar(record,index);this.avatars.push(avatar);this.object.add(avatar.object);avatar.object.traverse(node=>{if(node.isMesh&&!node.userData.overlay)this.selectables.push(node)})});
  }
  update(dt,camera){for(const avatar of this.avatars)avatar.update(dt,camera)}
  setNavigator(findPath){this.findPath=findPath}
  avatar(code){return this.avatars.find(a=>a.record.code===code)??null}
  /** Convoca un dipendente nell'Ufficio Boss. Ritorna {ok,reason}. */
  summon(code){const a=this.avatar(code);if(!a)return{ok:false,reason:'Dipendente non trovato'};if(mayAnimateWork(a))return{ok:false,reason:`${a.record.name} sta eseguendo un lavoro autorizzato: lo vedi appena finisce`};
    const used=new Set(this.avatars.filter(x=>x!==a&&x.mission?.kind==='office').map(x=>x.mission.slot));const slot=OFFICE_SPOTS.findIndex((_,i)=>!used.has(i));if(slot<0)return{ok:false,reason:"In ufficio non c'è più posto: congeda qualcuno"};
    const [x,z]=OFFICE_SPOTS[slot];return a.goTo(this.findPath,new THREE.Vector3(x,0,z),{kind:'office',slot,facing:Math.atan2(BOSS_SEAT[0]-x,BOSS_SEAT[1]-z),pose:'idle'})}
  /** Porta i partecipanti al tavolo del Forum. */
  gather(codes){return codes.slice(0,FORUM_SEATS.length).map((code,i)=>{const a=this.avatar(code);if(!a)return{code,ok:false,reason:'non trovato'};if(a.mission?.kind==='meeting')return{code,ok:true,already:true};if(mayAnimateWork(a))return{code,ok:false,reason:'sta lavorando'};const [x,z,facing]=FORUM_SEATS[i];return{code,...a.goTo(this.findPath,new THREE.Vector3(x,0,z),{kind:'meeting',facing,pose:'sit'})}})}
  /** Congeda: torna al proprio posto. */
  dismiss(code){const a=this.avatar(code);if(a?.mission)a.goHome(this.findPath)}
  dismissAll(kind){for(const a of this.avatars)if(a.mission&&(!kind||a.mission.kind===kind))a.goHome(this.findPath)}
  speak(code,seconds){const a=this.avatar(code);if(a)a.speaking=seconds}
  walkers(){return this.avatars.filter(a=>a.mission&&!a.mission.arrived).map(a=>a.object.position)}
  talkTargets(){return this.avatars.map(a=>({code:a.record.code,name:a.record.name,position:a.object.position}))}
  missions(){return this.avatars.filter(a=>a.mission).map(a=>({code:a.record.code,kind:a.mission.kind,arrived:!!a.mission.arrived,position:a.object.position.toArray().map(v=>+v.toFixed(2))}))}
  syncRecords(records=[]){for(const record of records){const avatar=this.avatars.find(item=>item.record.code===record.code);avatar?.sync(record)}}
  employeeFromObject(object){let node=object;while(node){if(node.userData?.employeeController)return node.userData.employeeController;node=node.parent}return null}
}

class EmployeeAvatar{
  constructor(record,index){
    this.record=record;this.index=index;this.operationalState=record.status??'powered_off';this.verifiedEvidence=false;
    this.ambientState=AMBIENT_STATES[index%AMBIENT_STATES.length];
    this.chibi=createChibi({...(TEAM_LOOKS[record.code]??{}),name:record.name});
    this.object=new THREE.Group();this.object.name=`EMP_${record.code}_${record.name}`;this.object.add(this.chibi.object);
    this.object.userData.employeeController=this;
    attachIndicators(this.object,record,this.operationalState);
    this.workstation=new THREE.Vector3(...WORKSTATIONS[index]);
    this.start=SOCIAL[this.ambientState]?.clone()??new THREE.Vector3(-26+index*3.4,0,index%2?1.5:-1.5);
    this.start.x+=(index%3-1)*.75;this.start.z+=(index%2?-.6:.6);
    this.object.position.copy(this.start);const center=SOCIAL[this.ambientState];this.object.rotation.y=center?Math.atan2(center.x-this.start.x,center.z-this.start.z):(index*1.7)%(Math.PI*2);
    this.target=this.start.clone();this.elapsed=0;this.departure=6+(index%6)*2.4;
  }
  sync(record){
    this.record={...this.record,...record};this.operationalState=record.status??this.operationalState;
    this.verifiedEvidence=record.execution_evidence_verified===1||record.execution_evidence_verified===true;
    const visual=this.object.userData.visual;
    if(visual){visual.state.material.color.setHex(STATE_COLORS[this.operationalState]??(this.ambientState==='meeting'?0x7955d9:['walking','coffee','conversation','dining','smoking_area','recreation','library','resting'].includes(this.ambientState)?0x2448d8:0x80869a));visual.notification.visible=Number(record.boss_attention)>0}
    if(['moving_to_workstation','awaiting_start','executing_real'].includes(this.operationalState)){this.ambientState=this.operationalState==='moving_to_workstation'?'walking':'waiting_at_workstation';this.target.copy(this.workstation)}
  }
  snapshot(){return {...this.record,operationalState:this.operationalState,ambientState:this.ambientState,verifiedEvidence:this.verifiedEvidence,visualState:this.operationalState==='assigned'&&this.elapsed>=this.departure?'moving/awaiting':'ambient simulation'}}
  goTo(findPath,target,opts){
    const path=findPath?.(this.object.position,target);
    if(!path)return{ok:false,reason:'Non trovo la strada'};
    this.mission={...opts,path,target,arrived:false};return{ok:true}
  }
  goHome(findPath){const path=findPath?.(this.object.position,this.start)??[this.start.clone()];this.mission={kind:'return',path,target:this.start,arrived:false,pose:'idle'}}
  followMission(dt){
    const m=this.mission;m.startedAt??=performance.now();m.elapsed=(m.elapsed??0)+dt;
    if(!m.arrived&&performance.now()-m.startedAt>45000){m.path=[m.target.clone()];this.object.position.copy(m.target)}   // entro 45 secondi reali arriva comunque
    if(m.arrived){const turn=Math.atan2(Math.sin(m.facing-this.object.rotation.y),Math.cos(m.facing-this.object.rotation.y));this.object.rotation.y+=turn*Math.min(1,dt*6);
      if(this.speaking>0)return m.pose==='sit'?'sit_talk':'talk';return m.pose}
    const next=m.path[0];const delta=next.clone().sub(this.object.position);delta.y=0;const d=delta.length();
    if(d<.12){m.path.shift();if(!m.path.length){this.object.position.copy(m.target);if(m.kind==='return'){this.mission=null;return 'idle'}m.arrived=true;window.dispatchEvent(new CustomEvent('team-arrived',{detail:{code:this.record.code,kind:m.kind}}))}return 'walk'}
    delta.normalize();this.object.position.addScaledVector(delta,Math.min(d,dt*1.9));
    const heading=Math.atan2(delta.x,delta.z);this.object.rotation.y+=Math.atan2(Math.sin(heading-this.object.rotation.y),Math.cos(heading-this.object.rotation.y))*Math.min(1,dt*10);
    return 'walk'
  }
  update(dt,camera){
    this.elapsed+=dt;this.speaking=Math.max(0,(this.speaking??0)-dt);let pose;
    if(this.mission&&!mayAnimateWork(this)){pose=this.followMission(dt);this.chibi.animate(pose,dt);const label=this.object.userData.visual?.label;if(label&&camera)label.visible=!quiet&&camera.position.distanceTo(this.object.position)<LABEL_DISTANCE;const v=this.object.userData.visual;if(v){v.state.visible=!quiet;v.notification.visible=!quiet&&Number(this.record.boss_attention)>0}return}
    if(this.operationalState==='assigned'&&this.elapsed>=this.departure&&this.ambientState!=='waiting_at_workstation'){this.ambientState='walking';this.target.copy(this.workstation);pose=this.move(dt,true)}
    else if(this.operationalState==='moving_to_workstation')pose=this.move(dt);
    else if(mayAnimateWork(this)){this.object.position.lerp(this.workstation,.08);pose='sit_type'}
    else pose=AMBIENT_POSE[this.ambientState]??'idle';
    this.chibi.animate(pose,dt);
    const label=this.object.userData.visual?.label;
    if(label&&camera)label.visible=!quiet&&camera.position.distanceTo(this.object.position)<LABEL_DISTANCE;
    const v=this.object.userData.visual;if(v){v.state.visible=!quiet;v.notification.visible=!quiet&&Number(this.record.boss_attention)>0}
  }
  move(dt,simulated=false){
    const delta=this.target.clone().sub(this.object.position);delta.y=0;
    if(delta.length()<.22){if(simulated||this.operationalState==='moving_to_workstation')this.ambientState='waiting_at_workstation';return 'idle'}
    delta.normalize();this.object.position.addScaledVector(delta,dt*1.4);
    const heading=Math.atan2(delta.x,delta.z);this.object.rotation.y+=Math.atan2(Math.sin(heading-this.object.rotation.y),Math.cos(heading-this.object.rotation.y))*Math.min(1,dt*10);
    return 'walk';
  }
}

function attachIndicators(root,record,state){
  const overlay=mat=>{mat.depthTest=false;return mat};
  const stateIcon=new THREE.Mesh(new THREE.OctahedronGeometry(.09),overlay(new THREE.MeshBasicMaterial({color:STATE_COLORS[state]??0x80869a})));stateIcon.position.set(-.5,2.05,0);stateIcon.renderOrder=22;
  const notification=new THREE.Mesh(new THREE.SphereGeometry(.08,12,8),overlay(new THREE.MeshBasicMaterial({color:0xd8223a})));notification.position.set(.5,2.05,0);notification.renderOrder=23;notification.visible=Number(record.boss_attention)>0;
  const label=makeLabel(record.code,record.name);label.position.y=2.05;
  for(const o of [stateIcon,notification,label])o.userData.overlay=true;
  root.add(stateIcon,notification,label);root.userData.visual={state:stateIcon,notification,label};
}
// cartellino discreto: nome in evidenza, codice piccolo
function makeLabel(code,name){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=72;const c=canvas.getContext('2d');
  c.fillStyle='#fffaf2e8';roundRect(c,2,2,252,68,34);c.fill();c.fillStyle='#ff7048';c.beginPath();c.arc(36,36,10,0,Math.PI*2);c.fill();
  c.fillStyle='#202740';c.font='700 26px Segoe UI';c.fillText(name,56,34);c.fillStyle='#7a8199';c.font='600 15px Segoe UI';c.fillText(code,56,56);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  // dimensione costante sullo schermo (non diventa enorme da vicino)
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false,sizeAttenuation:false}));sprite.scale.set(.11,.031,1);sprite.renderOrder=20;return sprite;
}
function roundRect(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()}
