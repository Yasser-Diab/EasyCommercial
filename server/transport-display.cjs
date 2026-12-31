const plateLabel=transport=>[String(transport?.vehicle_plate||'').trim(),String(transport?.vehicle_plate_en||'').trim()].filter(Boolean).map(value=>'\u2068'+value+'\u2069').join(' ‣ ');
module.exports={plateLabel};
