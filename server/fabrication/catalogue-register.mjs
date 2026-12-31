// Catalogue-only compatibility API. Legacy/workbook profile rows are ignored.
import {approvedCatalogue} from './profile-library.mjs';
export const catalogueRegister=approvedCatalogue;
export const mappedCatalogueProfiles=[];
export function mergeCatalogueProfiles(){return approvedCatalogue.profiles.map(p=>[p.category,p.system,p.code,'Profile',p.label,p.source,p.locator,p.ar,'catalogue',p.evidence.length,p.role]);}
export function catalogueReviewSummary(){return {files:approvedCatalogue.sources.length,pages:approvedCatalogue.sources.reduce((n,s)=>n+s.pages,0),indexedCodes:approvedCatalogue.profiles.length,unassigned:approvedCatalogue.profiles.filter(p=>!p.role_verified).length};}
