package com.nexus.erpbackend.application.readside;

import com.nexus.erpbackend.presentation.readside.wip.WipSummaryResponse;
import com.nexus.erpbackend.presentation.statelog.StateLogResponse;
import com.nexus.erpbackend.application.statelog.StateLogStore;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static com.nexus.erpbackend.application.readside.ReadSideUtil.normalize;
import static com.nexus.erpbackend.application.readside.ReadSideUtil.step;
import static com.nexus.erpbackend.application.readside.ReadSideUtil.text;

@Service
public class WipReadSideService {
    private final StateLogStore store;

    public WipReadSideService(StateLogStore store) {
        this.store = store;
    }

    public WipSummaryResponse buildSummary(String moIdRaw) {
        String moId = normalize(moIdRaw);
        String traceToken = "TRC-PROD-" + moId;

        List<StateLogResponse> logs = store.list(traceToken, null, 2000);

        StateLogResponse mat = null;
        StateLogResponse proc = null;
        StateLogResponse putaway = null;

        for (StateLogResponse l : logs) {
            if (l == null) continue;
            String et = normalize(l.getEventType());
            if (et.equals("MaterialsIssuedToMo@v1")) mat = l;
            if (et.equals("ProcessCompleted@v1")) proc = l;

            if (et.equals("PhysicalStockAdjusted@v1")) {
                String ref = text(l.getDecisionOutput(), "referenceId");
                if (!ref.isEmpty() && !ref.equals(moId)) continue;
                String reason = text(l.getDecisionOutput(), "reason");
                if (!reason.contains("Putaway from")) continue;
                if (reason.toLowerCase().contains("rollback")) continue;
                putaway = l;
            }
        }

        List<String> issues = new ArrayList<>();
        String stage;
        if (mat == null) {
            issues.add("MISSING_MATERIAL_ISSUE_EVENT");
            stage = "MATERIAL_PENDING";
        } else if (proc == null) {
            issues.add("MISSING_PROCESS_COMPLETED_EVENT");
            stage = "PROCESS_PENDING";
        } else if (putaway == null) {
            issues.add("MISSING_PUTAWAY_EVENT");
            stage = "PUTAWAY_PENDING";
        } else {
            stage = "CLOSED";
        }

        Map<String, Object> steps = new HashMap<>();
        steps.put("MATERIAL_ISSUE", step(mat != null, mat));
        steps.put("PROCESS_COMPLETED", step(proc != null, proc));
        steps.put("PUTAWAY", step(putaway != null, putaway));

        WipSummaryResponse out = new WipSummaryResponse();
        out.setMoId(moId);
        out.setTraceToken(traceToken);
        out.setStage(stage);
        out.setSteps(steps);
        out.setIssues(issues);
        return out;
    }
}



