import { useEffect, useState } from 'react';
import { toast } from 'sonner';

/**
 * Hook to poll entity records for real-time updates during processing
 * @param {Object} entityAPI - Base44 entity API (e.g., base44.entities.PolicyRecord)
 * @param {string} recordId - Record ID to poll
 * @param {string} currentStatus - Current extraction_status
 * @param {Function} onRecordUpdate - Callback when record updates
 * @param {Function} onRefresh - Optional refresh callback
 * @param {boolean} isTemplateMode - Whether in template mode (disable polling)
 */
export function useExtractionPolling(entityAPI, recordId, currentStatus, onRecordUpdate, onRefresh, isTemplateMode = false) {
  const [isPolling, setIsPolling] = useState(false);

  useEffect(() => {
    const shouldPoll = currentStatus === 'processing' && !isTemplateMode && recordId;
    
    if (shouldPoll && !isPolling) {
      setIsPolling(true);
      const pollInterval = setInterval(async () => {
        try {
          const updatedRecords = await entityAPI.filter({ id: recordId }, null, 1);
          if (updatedRecords && updatedRecords.length > 0) {
            const updatedRecord = updatedRecords[0];
            // Stop polling if status changed from 'processing'
            if (updatedRecord.extraction_status !== 'processing') {
              onRecordUpdate(updatedRecord);
              setIsPolling(false);
              clearInterval(pollInterval);
              toast.success('Extraction tamamlandı!');
              if (onRefresh) await onRefresh();
            } else {
              // Check if extracted_data changed
              const prevData = JSON.stringify(updatedRecord.extracted_data || {});
              const newData = JSON.stringify(updatedRecord.extracted_data || {});
              if (prevData !== newData) {
                onRecordUpdate(updatedRecord);
              }
            }
          }
        } catch (e) {
          console.error('Polling error:', e);
        }
      }, 2000); // Poll every 2 seconds

      // Cleanup on unmount or when record changes
      return () => {
        clearInterval(pollInterval);
        setIsPolling(false);
      };
    } else if (!shouldPoll) {
      setIsPolling(false);
    }
  }, [currentStatus, recordId, isTemplateMode]);

  return { isPolling };
}