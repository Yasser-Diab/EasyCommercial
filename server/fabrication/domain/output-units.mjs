export const outputUnits=['mm','cm','m'];
export const defaultOutputUnit='cm';
const units={mm:{factor:1,ar:'مم',places:0},cm:{factor:10,ar:'سم',places:1},m:{factor:1000,ar:'م',places:3}};

export function outputUnit(value){
  return outputUnits.includes(value)?value:defaultOutputUnit;
}

export function outputUnitLabel(value,lang){
  const unit=outputUnit(value);
  return lang==='ar'?units[unit].ar:unit;
}

export function outputMeasure(millimetres,value){
  if(millimetres==null||millimetres===''||!Number.isFinite(Number(millimetres)))return '—';
  const {factor,places}=units[outputUnit(value)];
  const number=Number(millimetres)/factor;
  const [whole,fraction='']=number.toFixed(places+3).split('.');
  const decimals=fraction.replace(/0+$/,'').padEnd(places,'0');
  return decimals?whole+'.'+decimals:whole;
}

export function outputDescription(description,unit,lang){
  const measurement=/((?:fixed |ثابت )[^·]*?\s|(?:arch rise |ارتفاع القوس ))([0-9]+(?:\.[0-9]+)?)(?: mm| مم)?(?=\s*·|$)/g;
  return String(description??'').replace(measurement,
    (_,prefix,value)=>prefix+outputMeasure(value,unit)+' '+outputUnitLabel(unit,lang));
}
