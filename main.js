// Author: Assaf Ben Yosef
// Copyright (c) 2026 Assaf Ben Yosef
// SPDX-License-Identifier: MIT
// Stairs4Alpinism RT v1.0.6 development candidate
var FLOW_NOT_LOADED=0,FLOW_LOADED=1,FLOW_RUNNING=2,FLOW_ENDED=3,FLOW_FATAL=4;
var gFlowStatus=FLOW_NOT_LOADED;
// 30 samples at nominal 1 Hz evaluate cadence; NaN marks an unavailable sample.
var ALT_HISTORY_SIZE=30,ALT_LOOKBACK_SAMPLES=12;
var ASC_EVENT_NONE=0,ASC_EVENT_START=1,ASC_EVENT_COMMIT=2,ASC_EVENT_REJECT=3,ASC_EVENT_MERGE=4;
var gAltHistory=null,gAltWrite=0,gAltCount=0;
var gLastSecond=-1,gLazyDirection=0,gAscentMeters=0;
var gAscentStart=-1,gLastValidPace=-1;
var PACE_SMOOTHING_FACTOR=0.10;
var gDisplayedPace=-1,gLastDisplayedPace=-1;
var gSegStart=-1,gSegAlt=NaN,gSegLast=-1,gSegEndAlt=NaN,gSegLevel=0,gSegConfirmed=false,gCommitted=0,gProvisional=0,gCommittedSeconds=0,gEvent=ASC_EVENT_NONE,gRawOpt=NaN,gRate=0;
var gCycles=0,gCycleArmed=true;
var gDirectionCandidate=0,gDirectionCount=0;
var gFastDirection=0,gUiCandidate=0,gUiCount=0,gVerticalPace=NaN;
var gBattery,gRemainSec=-1,gRemainAlt=-1,gOpt=300,gSessionValid=false;
var gRegN=0,gRegMeanT=0,gRegMeanHr=0,gRegSxx=0,gRegSxy=0;
var PRED_SAMPLE_SEC=20,PRED_WINDOW=60,gPredLastSec=-1,gPredB=null,gPredG=null,gPredT=null,gPredWrite=0,gPredCount=0,gPredOrigin=NaN,gPredReady=false;
// Display-only state stopwatch. uiRestLeft carries 3*seconds+state, or -1.
var STATE_TIMER_MIN=6,STATE_TIMER_HOLD=10;
var gTimerState=-1,gTimerSeconds=0,gTimerHeld=-1,gTimerHoldLeft=0;
var gAscSeconds=0,gDescSeconds=0,gRestSeconds=0;
var HR_MAX=177;
var OPT_HR_RATIO=0.80,OPT_HR_END=Math.round(HR_MAX*OPT_HR_RATIO);
var OPT_RISE=1.005,OPT_FALL=0.99,OPT_REC=0.4,OPT_BUCKETS=15;
// Completed minute buckets plus scalar counters for the current minute.
var gOptAscMinutes=null,gOptValidMinutes=null,gOptMinute=-1;
var gOptAsc=0,gOptCount=0,gOptCurrentAsc=0,gOptCurrentValid=0;
var resetOptWindow=function(){
 gOptMinute=-1;gOptAsc=0;gOptCount=0;gOptCurrentAsc=0;gOptCurrentValid=0;
 for(var i=0;i<OPT_BUCKETS;i++){gOptAscMinutes[i]=0;gOptValidMinutes[i]=0;}
};
var updateOptWindow=function(sec){
 var minute=Math.floor(sec/60);
 if(gOptMinute<0||minute-gOptMinute>=OPT_BUCKETS||minute<gOptMinute){
  resetOptWindow();gOptMinute=minute;
 }else if(minute>gOptMinute){
  var slot=gOptMinute%OPT_BUCKETS;
  gOptAscMinutes[slot]=gOptCurrentAsc;gOptValidMinutes[slot]=gOptCurrentValid;
  gOptAsc+=gOptCurrentAsc;gOptCount+=gOptCurrentValid;
  // Clear expired buckets, including skipped minutes; at most 14 iterations.
  for(var m=gOptMinute+1;m<=minute;m++){
   slot=m%OPT_BUCKETS;
   gOptAsc-=gOptAscMinutes[slot];gOptCount-=gOptValidMinutes[slot];
   gOptAscMinutes[slot]=0;gOptValidMinutes[slot]=0;
  }
  gOptCurrentAsc=0;gOptCurrentValid=0;gOptMinute=minute;
 }
 if(gLazyDirection===1)gOptCurrentAsc++;
 gOptCurrentValid++;
};
var totalOpt=function(){
 var n=gOptCount+gOptCurrentValid;
 return n>0?gOpt*(OPT_REC+(1-OPT_REC)*(gOptAsc+gOptCurrentAsc)/n):-1;
};
var ZONE1_START_RATIO=0.50,ZONE1_END_RATIO=0.60,ZONE2_END_RATIO=0.70;
var ZONE1_START=HR_MAX*ZONE1_START_RATIO;
var gBatteryHr1=NaN,gBatteryHr2=NaN,gBatteryHr3=NaN,gBatteryHr4=NaN,gBatteryHr5=NaN;
var ZONE1_END=HR_MAX*ZONE1_END_RATIO;
var ZONE2_END=Math.round(HR_MAX*ZONE2_END_RATIO); // Preserve whole-BPM boundary.
// Battery calibration: percentage points per minute, including former K multiplier.
var BATTERY_HIGH_HR_RATIO=0.85;
var BATTERY_HIGH_HR=Math.round(HR_MAX*BATTERY_HIGH_HR_RATIO);
var BATTERY_DRAIN_Z1_END=0.5,BATTERY_DRAIN_Z2_END=2.7,BATTERY_DRAIN_HIGH=25;
var BATTERY_RECOVERY_MAX=0.5,BATTERY_MIN=0,BATTERY_MAX=100;
var SECONDS_PER_MINUTE=60;
var BATTERY_EXP_Z2=Math.log(BATTERY_DRAIN_Z2_END/BATTERY_DRAIN_Z1_END)/(ZONE2_END-ZONE1_END);
gBattery=BATTERY_MAX;
var BATTERY_EXP_HIGH=Math.log(BATTERY_DRAIN_HIGH/BATTERY_DRAIN_Z2_END)/(BATTERY_HIGH_HR-ZONE2_END);
var gEH1=NaN,gEH2=NaN,gEH3=NaN,gEH4=NaN,gEH5=NaN,gEH6=NaN,gEH7=NaN;
var gEP1=NaN,gEP2=NaN,gEP3=NaN,gEP4=NaN,gEP5=NaN,gEP6=NaN,gEP7=NaN;
function onLoad(input,output){
 if(gFlowStatus!==FLOW_NOT_LOADED){gFlowStatus=FLOW_FATAL;return;}
 gBattery=BATTERY_MAX;gRemainSec=-1;gRemainAlt=-1;gOpt=300;gSessionValid=false;
 gBatteryHr1=NaN;gBatteryHr2=NaN;gBatteryHr3=NaN;gBatteryHr4=NaN;gBatteryHr5=NaN;
 output.uiOpt=gOpt;output.uiRemainAlt=-1;output.uiTotalPace=-1;output.uiOptTotal=-1;
 gCycles=0;gCycleArmed=true;output.uiCycles=0;
 output.uiHr=-1;output.uiElapsed=0;output.uiAscent=0;output.uiPace=-1;
 gAltHistory=null;gAltWrite=0;gAltCount=0;gLastSecond=-1;gLazyDirection=0;gDirectionCandidate=0;gDirectionCount=0;gFastDirection=0;gUiCandidate=0;gUiCount=0;gVerticalPace=NaN;gAscentMeters=0;gAscentStart=-1;gLastValidPace=-1;gDisplayedPace=-1;gLastDisplayedPace=-1;
 
 gRegN=0;gRegMeanT=0;gRegMeanHr=0;gRegSxx=0;gRegSxy=0;resetPredictionHistory();
 gTimerState=-1;gTimerSeconds=0;gTimerHeld=-1;gTimerHoldLeft=0;gAscSeconds=0;gDescSeconds=0;gRestSeconds=0;
 output.uiRestLeft=-1;output.uiAscPct=0;output.uiDescPct=0;output.uiRestPct=0;
 resetSegmentAll();resetEfficiency();publishDiagnostics(output,NaN,-1,NaN);
 gFlowStatus=FLOW_LOADED;
}
function onExerciseStart(input,output){
 if(gFlowStatus!==FLOW_LOADED){gFlowStatus=FLOW_FATAL;return;}
 gBattery=BATTERY_MAX;gRemainSec=-1;gRemainAlt=-1;gOpt=300;gSessionValid=false;
 gBatteryHr1=NaN;gBatteryHr2=NaN;gBatteryHr3=NaN;gBatteryHr4=NaN;gBatteryHr5=NaN;
 output.uiOpt=gOpt;output.uiRemainAlt=-1;output.uiTotalPace=-1;output.uiOptTotal=-1;
 gCycles=0;gCycleArmed=true;output.uiCycles=0;
 output.uiHr=-1;output.uiElapsed=0;output.uiAscent=0;output.uiPace=-1;
 // Allocate and initialize all fixed runtime buffers at exercise START.
 if(gAltHistory===null)gAltHistory=new Array(ALT_HISTORY_SIZE);
 gOptAscMinutes=new Array(OPT_BUCKETS);gOptValidMinutes=new Array(OPT_BUCKETS);resetOptWindow();
 gPredB=new Array(PRED_WINDOW);gPredG=new Array(PRED_WINDOW);gPredT=new Array(PRED_WINDOW);
 for(var i=0;i<ALT_HISTORY_SIZE;i++)gAltHistory[i]=NaN;
 for(var i=0;i<PRED_WINDOW;i++){gPredB[i]=NaN;gPredG[i]=NaN;gPredT[i]=NaN;}
 gAltWrite=0;gAltCount=0;gLastSecond=-1;gLazyDirection=0;gDirectionCandidate=0;gDirectionCount=0;gFastDirection=0;gUiCandidate=0;gUiCount=0;gVerticalPace=NaN;gAscentMeters=0;gAscentStart=-1;gLastValidPace=-1;gDisplayedPace=-1;gLastDisplayedPace=-1;
 
 gRegN=0;gRegMeanT=0;gRegMeanHr=0;gRegSxx=0;gRegSxy=0;resetPredictionHistory();
 gTimerState=-1;gTimerSeconds=0;gTimerHeld=-1;gTimerHoldLeft=0;gAscSeconds=0;gDescSeconds=0;gRestSeconds=0;
 output.uiRestLeft=-1;output.uiAscPct=0;output.uiDescPct=0;output.uiRestPct=0;
 resetSegmentAll();resetEfficiency();publishDiagnostics(output,NaN,-1,NaN);
 gFlowStatus=FLOW_RUNNING;
}
function onExercisePause(input,output){}
var validHrBpmFromInput=function(hrInput){
  return (typeof hrInput==='number'&&isFinite(hrInput)&&hrInput>0)?hrInput*60:NaN;
 };
 // Activity counters unchanged; stopwatch is display-only.
 var updateActivityStats=function(output){
 if(gLazyDirection===1)gAscSeconds++;
 else if(gLazyDirection===2)gDescSeconds++;
 else gRestSeconds++;
 if(gTimerState!==gLazyDirection){
  if(gTimerSeconds>=STATE_TIMER_MIN){
   gTimerHeld=3*gTimerSeconds+gTimerState;gTimerHoldLeft=STATE_TIMER_HOLD;
  }
  gTimerState=gLazyDirection;gTimerSeconds=0;
 }
 gTimerSeconds++;
 if(gTimerHoldLeft>0){output.uiRestLeft=gTimerHeld;gTimerHoldLeft--;}
 else output.uiRestLeft=gTimerSeconds>=STATE_TIMER_MIN?3*gTimerSeconds+gTimerState:-1;
 publishTimeShares(output);
 };

// Display-only largest-remainder rounding; counts remain unchanged.
var publishTimeShares=function(output){
 var total=gAscSeconds+gDescSeconds+gRestSeconds;
 if(total<=0){output.uiAscPct=0;output.uiRestPct=0;output.uiDescPct=0;return;}
 var a=gAscSeconds*100/total,r=gRestSeconds*100/total,d=gDescSeconds*100/total;
 var ai=Math.floor(a),ri=Math.floor(r),di=Math.floor(d);
 a-=ai;r-=ri;d-=di;
 var left=100-ai-ri-di;
 for(var i=0;i<left;i++){
  if(a>=r&&a>=d){ai++;a=-1;}else if(r>=d){ri++;r=-1;}else{di++;d=-1;}
 }
 output.uiAscPct=ai;output.uiRestPct=ri;output.uiDescPct=di;
};

var resetDirection=function(){
 gLazyDirection=0;gDirectionCandidate=0;gDirectionCount=0;
 gFastDirection=0;gUiCandidate=0;gUiCount=0;gVerticalPace=NaN;
};
var confirmDirection=function(candidate){
 if(candidate===gLazyDirection){gDirectionCandidate=gLazyDirection;gDirectionCount=0;return;}
 if(candidate!==gDirectionCandidate){gDirectionCandidate=candidate;gDirectionCount=1;}
 else gDirectionCount++;
 var required=gLazyDirection===0?2:candidate===0?5:3;
 if(gDirectionCount>=required){gLazyDirection=candidate;gDirectionCount=0;}
};
var confirmUiDirection=function(candidate){
 if(candidate===gFastDirection){gUiCandidate=gFastDirection;gUiCount=0;return;}
 if(candidate!==gUiCandidate){gUiCandidate=candidate;gUiCount=1;}else gUiCount++;
 var required=gFastDirection===0?2:candidate===0?3:3;
 if(gUiCount>=required){gFastDirection=candidate;gUiCount=0;}
};
var updateDirection=function(current,valid){
 // Shared bounded altitude ring; independent causal windows and hysteresis.
 gAltHistory[gAltWrite]=current;
 gAltWrite++;if(gAltWrite===ALT_HISTORY_SIZE)gAltWrite=0;
 if(gAltCount<ALT_HISTORY_SIZE)gAltCount++;
 if(!valid){resetDirection();return;}
 var fast=gAltCount>=4?gAltHistory[(gAltWrite+ALT_HISTORY_SIZE-4)%ALT_HISTORY_SIZE]:NaN;
 if(isFinite(fast)){
  var fs=Math.round((current-fast)/3*1000000)/1000000;
  confirmUiDirection(fs>=.05?1:fs<=-.05?2:0);
 }else{gFastDirection=0;gUiCandidate=0;gUiCount=0;}
 var past=gAltCount>=16?gAltHistory[(gAltWrite+ALT_HISTORY_SIZE-16)%ALT_HISTORY_SIZE]:NaN;
 if(!isFinite(past)){
  gLazyDirection=0;gDirectionCandidate=0;gDirectionCount=0;gVerticalPace=NaN;return;
 }
 var speed=Math.round((current-past)/15*1000000)/1000000;
 gVerticalPace=(current-past)*3600/15;
 confirmDirection(speed>=.05?1:speed<=-.05?2:0);
};

var resetSegmentAll=function(){gSegStart=-1;gSegAlt=NaN;gSegLast=-1;gSegEndAlt=NaN;gSegLevel=0;gSegConfirmed=false;gCommitted=0;gProvisional=0;gCommittedSeconds=0;gEvent=ASC_EVENT_NONE;gRawOpt=NaN;gRate=0;};
var closeSegment=function(){
 if(gSegStart<0)return;
 if(gSegConfirmed){gCommitted+=Math.max(0,gSegEndAlt-gSegAlt);gCommittedSeconds+=Math.max(0,gSegLast-gSegStart);gEvent=ASC_EVENT_COMMIT;}
 else gEvent=ASC_EVENT_REJECT;
 gSegStart=-1;gSegLevel=0;gSegConfirmed=false;gProvisional=0;gAscentMeters=gCommitted;
};
var updatePace=function(sec,current,valid,output){
 var pace=-1;gEvent=ASC_EVENT_NONE;
 if(!valid||gFastDirection===2)closeSegment();
 else if(gFastDirection===1){
  if(gSegStart<0){
   gSegStart=sec;gSegAlt=current;gSegEndAlt=current;gSegConfirmed=false;gEvent=ASC_EVENT_START;
   for(var k=1;k<=ALT_LOOKBACK_SAMPLES&&k<gAltCount;k++){
    var v=gAltHistory[(gAltWrite+ALT_HISTORY_SIZE-1-k)%ALT_HISTORY_SIZE];
    if(!isFinite(v))break;
    if(v<gSegAlt){gSegAlt=v;gSegStart=sec-k;}
   }
  }else if(gSegLevel>0)gEvent=ASC_EVENT_MERGE;
  gSegLevel=0;gSegLast=sec;gSegEndAlt=Math.max(gSegEndAlt,current);
 }else if(gSegStart>=0){gSegLevel++;if(gSegLevel>=7)closeSegment();}
 if(gSegStart>=0){
  if(gLazyDirection===1)gSegConfirmed=true;
  gProvisional=Math.max(0,gSegEndAlt-gSegAlt);
  if(sec>gSegStart)pace=Math.round(Math.max(0,current-gSegAlt)*3600/(sec-gSegStart));
 }
 gAscentMeters=gCommitted+gProvisional;
 if(gLazyDirection===1){if(gAscentStart<0)gAscentStart=sec;if(pace>=0&&gFastDirection===1)gLastValidPace=pace;}
 else gAscentStart=-1;
 // UI-only smoothing; keep raw pace and its analytical consumers unchanged.
 var shown=-1;
 if(gLazyDirection===1){
  if(pace>=0&&isFinite(pace)){
   if(gDisplayedPace<0)gDisplayedPace=pace;
   else gDisplayedPace+=PACE_SMOOTHING_FACTOR*(pace-gDisplayedPace);
   if(gFastDirection===1)gLastDisplayedPace=gDisplayedPace;
   shown=Math.round(gDisplayedPace);
  }
 }else gDisplayedPace=gLastDisplayedPace;
 output.uiPace=gLazyDirection===1?shown:Math.round(gLastDisplayedPace);
 
 return gLazyDirection===1?pace:-1;
};

var updateSlopes=function(sec,slopeHrBpm){
 // Online least-squares slope; endpoint debug removed.
 var regSlope=NaN;
 if(gLazyDirection===1){
  var elapsed=sec-gAscentStart;
  if(isFinite(slopeHrBpm)){
   gRegN++;
   var dt=elapsed-gRegMeanT,dh=slopeHrBpm-gRegMeanHr;
   gRegMeanT+=dt/gRegN;gRegMeanHr+=dh/gRegN;
   gRegSxx+=dt*(elapsed-gRegMeanT);gRegSxy+=dt*(slopeHrBpm-gRegMeanHr);
   if(gRegN>=2&&gRegSxx>0)regSlope=60*gRegSxy/gRegSxx;
  }
 }else{
  
  gRegN=0;gRegMeanT=0;gRegMeanHr=0;gRegSxx=0;gRegSxy=0;
 }
 // Three-second gate is UI only; FIT retains early slope samples.
 

 return regSlope;
};


// Pure scalar functions: approved piecewise-linear OPT blend.
var slopeCorrection=function(s){
 var x=Math.abs(s),r=0;
 if(x<=1)r=.05*x;
 else if(x<=5)r=.05+.15*(x-1)/4;
 else if(x<=10)r=.20+.20*(x-5)/5;
 else r=.60;
 return s>0?-r:s<0?r:0;
};
var slopeWeight=function(h){
 if(h<=0)return 0;
 if(h<=5)return .25*h/5;
 if(h<=10)return .25+.25*(h-5)/5;
 if(h<=20)return .50+.20*(h-10)/10;
 if(h<=30)return .70+.10*(h-20)/10;
 return .80;
};
var headroomCorrection=function(h){
 if(h<=0)return -.60;
 if(h<=5)return -.60+.40*h/5;
 if(h<=10)return -.20+.20*(h-5)/5;
 if(h<=20)return .10*(h-10)/10;
 if(h<=30)return .10+.10*(h-20)/10;
 return .20;
};
var rawOpt=function(pace,hr,slope){
 var h=OPT_HR_END-hr,w=slopeWeight(h);
 return pace*(1+w*slopeCorrection(slope)+(1-w)*headroomCorrection(h));
};
var updateOpt=function(pace,hr,slope){
 gRawOpt=NaN;
 if(gLazyDirection!==1||!isFinite(hr))return;
 if(pace<0||!isFinite(pace)||!isFinite(slope))return;
 var target=rawOpt(pace,hr,slope);gRawOpt=target;
 if(!isFinite(target)||target<0)return;
 gOpt=Math.max(gOpt*OPT_FALL,Math.min(gOpt*OPT_RISE,target));
};

// Experimental continuous piecewise drain, in percentage points per ASC minute.
// Above the high anchor, continue the exponential; no rate cap approved yet.
var batteryRate=function(hr){
 if(!isFinite(hr)||hr<=ZONE1_START)return 0;
 if(hr<=ZONE1_END)return BATTERY_DRAIN_Z1_END*(hr-ZONE1_START)/(ZONE1_END-ZONE1_START);
 if(hr<=ZONE2_END)return BATTERY_DRAIN_Z1_END*Math.exp(BATTERY_EXP_Z2*(hr-ZONE1_END));
 return BATTERY_DRAIN_Z2_END*Math.exp(BATTERY_EXP_HIGH*(hr-ZONE2_END));
};
var batteryRecoveryRate=function(hr){
 if(!isFinite(hr)||hr<=0||hr>=ZONE1_END)return 0;
 if(hr<=ZONE1_START)return BATTERY_RECOVERY_MAX;
 return BATTERY_RECOVERY_MAX*(ZONE1_END-hr)/(ZONE1_END-ZONE1_START);
};
var resetBatteryHistory=function(){
 gBatteryHr1=NaN;gBatteryHr2=NaN;gBatteryHr3=NaN;gBatteryHr4=NaN;gBatteryHr5=NaN;
};
// Fixed five scalar slots: no new arrays or per-evaluate allocation.
var updateBattery=function(hr){
 gRate=0;
 if(isFinite(hr)&&hr>0){
  gBatteryHr5=gBatteryHr4;gBatteryHr4=gBatteryHr3;gBatteryHr3=gBatteryHr2;
  gBatteryHr2=gBatteryHr1;gBatteryHr1=hr;
 }
 var sum=0,n=0;
 if(isFinite(gBatteryHr1)){sum+=gBatteryHr1;n++;}
 if(isFinite(gBatteryHr2)){sum+=gBatteryHr2;n++;}
 if(isFinite(gBatteryHr3)){sum+=gBatteryHr3;n++;}
 if(isFinite(gBatteryHr4)){sum+=gBatteryHr4;n++;}
 if(isFinite(gBatteryHr5)){sum+=gBatteryHr5;n++;}
 // Keep the diagnostic rate as commanded ASC depletion; recovery is not encoded in it.
 if(isFinite(hr)&&hr>0&&n>0){
  if(gLazyDirection===1){
   gRate=batteryRate(sum/n);gBattery=Math.max(BATTERY_MIN,gBattery-gRate/SECONDS_PER_MINUTE);
  }else if(gLazyDirection===0||gLazyDirection===2){
   gBattery=Math.min(BATTERY_MAX,gBattery+batteryRecoveryRate(sum/n)/SECONDS_PER_MINUTE);
  }
 }
};
// STEP32: store interval-start snapshots, bounded rolling history.
var resetPredictionHistory=function(){
 gPredWrite=0;gPredCount=0;gPredLastSec=-1;gPredOrigin=NaN;gPredReady=false;gRemainSec=-1;gRemainAlt=-1;
};
var updatePrediction=function(sec,beforeB,beforeG){
 if(gCycles<2)return;
 if(!isFinite(gPredOrigin))gPredOrigin=beforeB;
 // Snapshot interval start on the elapsed clock; never invent missing samples.
 if(gPredCount===0||sec-gPredLastSec>=PRED_SAMPLE_SEC){
  gPredB[gPredWrite]=beforeB;gPredG[gPredWrite]=beforeG;gPredT[gPredWrite]=sec-1;
  gPredLastSec=sec;
  gPredWrite=(gPredWrite+1)%PRED_WINDOW;
  if(gPredCount<PRED_WINDOW)gPredCount++;
 }
 var oldest=(gPredWrite+PRED_WINDOW-gPredCount)%PRED_WINDOW;
 // Expire snapshots older than the real 20-minute window.
 while(gPredCount>1&&sec-gPredT[oldest]>PRED_SAMPLE_SEC*PRED_WINDOW){
  gPredCount--;oldest=(oldest+1)%PRED_WINDOW;
 }
 var duration=sec-gPredT[oldest];
 var loss=gPredB[oldest]-gBattery,gain=gAscentMeters-gPredG[oldest];
 if(gPredOrigin-gBattery>=1)gPredReady=true;
 if(gBattery<=0){gRemainSec=0;gRemainAlt=0;return;}
 if(!gPredReady||loss<=0){gRemainSec=-1;gRemainAlt=-1;return;}
 gRemainSec=Math.min(10800,gBattery*duration/loss);
 gRemainAlt=Math.max(0,gain*gRemainSec/duration);
};
var updateCapacity=function(currentAscentPace,output){
 if(currentAscentPace>=0)gSessionValid=true;
 output.uiTotalPace=gLastSecond>0?Math.round(gAscentMeters*3600/gLastSecond):-1;
 output.uiOpt=gOpt;output.uiOptTotal=totalOpt();
 output.uiRemainAlt=gRemainAlt>=0?Math.round(gRemainAlt):-1;
};

// Silent paired-window efficiency. Seven contiguous valid processed ASC observations.
var resetEfficiency=function(){
 gEH1=NaN;gEH2=NaN;gEH3=NaN;gEH4=NaN;gEH5=NaN;gEH6=NaN;gEH7=NaN;
 gEP1=NaN;gEP2=NaN;gEP3=NaN;gEP4=NaN;gEP5=NaN;gEP6=NaN;gEP7=NaN;
};
var updateEfficiency=function(pace,hr){
 if(gLazyDirection!==1||!isFinite(pace)||pace<0||!isFinite(hr)||hr<=0){resetEfficiency();return NaN;}
 gEH7=gEH6;gEH6=gEH5;gEH5=gEH4;gEH4=gEH3;gEH3=gEH2;gEH2=gEH1;gEH1=hr;
 gEP7=gEP6;gEP6=gEP5;gEP5=gEP4;gEP4=gEP3;gEP3=gEP2;gEP2=gEP1;gEP1=pace;
 if(!isFinite(gEH7))return NaN;
 return (gEP1+gEP2+gEP3+gEP4+gEP5+gEP6+gEP7)/(gEH1+gEH2+gEH3+gEH4+gEH5+gEH6+gEH7);
};
// FIT payloads are numerical integers exactly representable as binary32.
// No bit reinterpretation, no clamp of active algorithm values for logging.
var encodeRange=function(v,lo,hi,scale,missing,overflow){
 if(!isFinite(v)||v===-9999)return missing;
 if(v<lo||v>hi)return overflow;
 return Math.round((v-lo)*scale);
};
var encodePace=function(v){
 // 4095 reserved for missing/out-of-range (0..4094 valid).
 return !isFinite(v)||v<0||v>4094?4095:Math.round(v);
};
var displayedRemainSec=function(){
 return gRemainSec>=10800?10800:gRemainSec>=0?Math.min(10799,Math.round(gRemainSec)):-1;
};
var packCore=function(){
 var secs=displayedRemainSec();
 return gLazyDirection+4*Math.round(gBattery)+512*(secs<0?16383:secs);
};
var packSlopeAlt=function(slope){
 var alt=gRemainAlt>=0?Math.round(gRemainAlt):NaN;
 return encodeRange(slope,-100,100,10,2047,2046)+2048*encodeRange(alt,0,3000,1,4095,4094);
};
var publishDiagnostics=function(output,slope,pace,eff){
 output.uiDrainHourly=gLastSecond>0?3600*(BATTERY_MAX-gBattery)/gLastSecond:0;
 output.logPack1=packCore();
 output.logPack2=packSlopeAlt(slope);
 output.logPack3=encodePace(gOpt)+4096*encodePace(pace);
 output.logS33Pack4=encodeRange(eff,0,20,50,1023,1022)+1024*encodeRange(gBattery,0,100,10,1023,1022)+1048576*gEvent;
 output.logS33Pack5=encodeRange(gCommitted,0,1638.1,10,16383,16382)+16384*encodeRange(gProvisional,0,102.1,10,1023,1022);
 output.logS33Pack6=gFastDirection+4*encodePace(gRawOpt)+16384*encodeRange(gRate,0,10.21,100,1023,1022);
};

function evaluate(input,output){
 if(gFlowStatus!==FLOW_RUNNING)return;
 var h=input.in_hr;
 if(typeof h==='number'&&isFinite(h)&&h>0){output.uiHr=Math.round(h*60);}
 else{output.uiHr=-1;}
 var a=input.in_alt;
 // 1 Hz source-backed clock; no retroactive state changes.
 var tm=input.in_time;
 if(typeof tm!=='number'||!isFinite(tm)||tm<0){resetOptWindow();gTimerState=-1;gTimerSeconds=0;gTimerHeld=-1;gTimerHoldLeft=0;output.uiRestLeft=-1;closeSegment();resetDirection();gAltCount=0;gAltWrite=0;gRegN=0;gRegMeanT=0;gRegMeanHr=0;gRegSxx=0;gRegSxy=0;resetPredictionHistory();resetBatteryHistory();gAscentStart=-1;gDisplayedPace=gLastDisplayedPace;output.uiOptTotal=-1;output.uiAscent=Math.round(gAscentMeters);output.uiTotalPace=gLastSecond>0?Math.round(gAscentMeters*3600/gLastSecond):-1;resetEfficiency();output.uiRemainAlt=-1;publishDiagnostics(output,NaN,-1,NaN);return;}
 var sec=Math.floor(tm);
 output.uiElapsed=sec;
 if(sec===gLastSecond)return;
 // Gaps invalidate direction history, but cumulative ascent is retained.
 if(gLastSecond>=0&&sec!==gLastSecond+1){closeSegment();resetDirection();gAltWrite=0;gAltCount=0;gAscentStart=-1;gLastValidPace=-1;gDisplayedPace=-1;gLastDisplayedPace=-1;output.uiPace=-1;
  
 gRegN=0;gRegMeanT=0;gRegMeanHr=0;gRegSxx=0;gRegSxy=0;
  // Preserve Prediction across forward gaps up to one snapshot interval.
  if(sec<gLastSecond||sec-gLastSecond>PRED_SAMPLE_SEC)resetPredictionHistory();
  if(sec<gLastSecond)resetOptWindow();
  resetEfficiency();resetBatteryHistory();
  // Do not bridge missing data into a fictitious REST or vertical step.
  
  gTimerState=-1;gTimerSeconds=0;gTimerHeld=-1;gTimerHoldLeft=0;
 }
 gLastSecond=sec;
 
 var valid=(typeof a==='number'&&isFinite(a));
 var current=valid?a:NaN;
 updateDirection(current,valid);
 // Rearm only on confirmed descent; LEVEL flicker cannot double count.
 if(gLazyDirection===2)gCycleArmed=true;
 if(gLazyDirection===1&&gCycleArmed){gCycles++;gCycleArmed=false;}
 output.uiCycles=gCycles;
 var beforeB=gBattery,beforeG=gAscentMeters;
 var currentAscentPace=updatePace(sec,current,valid,output);
 var slopeHrBpm=validHrBpmFromInput(h);
 var regSlope=updateSlopes(sec,slopeHrBpm);
 output.uiAscent=Math.round(gAscentMeters);
 updateActivityStats(output);
 updateOpt(currentAscentPace,slopeHrBpm,regSlope);
 updateOptWindow(sec);
 updateBattery(slopeHrBpm);
 updatePrediction(sec,beforeB,beforeG);
 updateCapacity(currentAscentPace,output);
 publishDiagnostics(output,regSlope,currentAscentPace,updateEfficiency(currentAscentPace,slopeHrBpm));
}
function getUserInterface(){return {template:'t'};}
function onExerciseEnd(input,output){
 if(gFlowStatus!==FLOW_RUNNING)return;
 closeSegment();output.uiAscent=Math.round(gAscentMeters);
 output.uiTotalPace=gLastSecond>0?Math.round(gAscentMeters*3600/gLastSecond):-1;
 gFlowStatus=FLOW_ENDED;
}
function getSummaryOutputs(input,output){
 if(gFlowStatus!==FLOW_ENDED)return [];
 // HR-only diagnostic has no summary fields to publish.
 return [];
}
