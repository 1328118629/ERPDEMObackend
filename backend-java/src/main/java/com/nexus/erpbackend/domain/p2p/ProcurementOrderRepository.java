package com.nexus.erpbackend.domain.p2p;

import java.util.Optional;

public interface ProcurementOrderRepository {
    Optional<ProcurementOrder> findById(String id);
    void save(ProcurementOrder order);
}
