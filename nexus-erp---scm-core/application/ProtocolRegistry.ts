
import { ProtocolContract } from '../types';

export const GLOBAL_PROTOCOLS: ProtocolContract[] = [
    {
        eventType: 'ProcessCompleted@v1',
        producer: 'PRODUCTION',
        requiredConsumers: ['ASSETS', 'IAM'],
        minimalPayloadKeys: ['moId', 'qty', 'assetId'],
        completionPolicy: 'ALL'
    },
    {
        eventType: 'AssetValidationConfirmed@v1',
        producer: 'ASSETS',
        requiredConsumers: ['IAM'],
        minimalPayloadKeys: ['isValid', 'originalEventId'],
        completionPolicy: 'ANY'
    },
    {
        eventType: 'AssetValidationRejected@v1',
        producer: 'ASSETS',
        requiredConsumers: ['GOVERNANCE'],
        minimalPayloadKeys: ['reason', 'variance'],
        completionPolicy: 'ANY'
    },
    {
        eventType: 'WageAccrualSuggested@v1',
        producer: 'IAM',
        requiredConsumers: ['FINANCE'],
        minimalPayloadKeys: ['amount', 'workerId'],
        completionPolicy: 'ANY'
    },
    {
        eventType: 'WageAccrued@v1',
        producer: 'FINANCE',
        requiredConsumers: ['IAM'],
        minimalPayloadKeys: ['amount', 'status'],
        completionPolicy: 'ALL'
    },
    {
        eventType: 'WageAccrualRejected@v1',
        producer: 'FINANCE',
        requiredConsumers: ['IAM'],
        minimalPayloadKeys: ['reason'],
        completionPolicy: 'ANY'
    }
];
