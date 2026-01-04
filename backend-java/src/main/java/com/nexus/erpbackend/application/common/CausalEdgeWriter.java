package com.nexus.erpbackend.application.common;

import com.nexus.erpbackend.presentation.statelog.StateLogRequest;

public interface CausalEdgeWriter {
    void writeEdges(StateLogRequest request);
}
