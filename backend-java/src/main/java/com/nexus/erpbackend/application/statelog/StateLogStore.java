package com.nexus.erpbackend.application.statelog;

import java.util.List;
import java.util.Optional;

import com.nexus.erpbackend.presentation.statelog.StateLogRequest;
import com.nexus.erpbackend.presentation.statelog.StateLogResponse;

public interface StateLogStore {
    void insert(StateLogRequest req);
    List<StateLogResponse> list(String traceToken, String subjectId, int limit);
    Optional<StateLogResponse> findByIdempotencyKey(String idempotencyKey);
}











