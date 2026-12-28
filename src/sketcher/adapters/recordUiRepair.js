import {useSketchStore} from '../SketcherStore.js';
import {uiRepairReceipt,appendUiRepairEvidence} from '../commands/uiRepairReceipt.js';
export function recordUiRepair(before,owner,changes){
 const after=useSketchStore.getState(),receipt=uiRepairReceipt(before,after,owner,changes);
 const patch=appendUiRepairEvidence(after,receipt);if(patch)useSketchStore.setState(patch);return receipt;
}
