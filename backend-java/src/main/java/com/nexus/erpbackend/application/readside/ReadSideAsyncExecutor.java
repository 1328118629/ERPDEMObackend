package com.nexus.erpbackend.application.readside;

import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

@Component
public class ReadSideAsyncExecutor {
    private final ExecutorService executor;

    public ReadSideAsyncExecutor() {
        int threads = Math.max(4, Runtime.getRuntime().availableProcessors());
        this.executor = Executors.newFixedThreadPool(threads);
    }

    public Executor executor() {
        return executor;
    }

    public <T> CompletableFuture<T> supply(Supplier<T> supplier, T fallback, Duration timeout) {
        return CompletableFuture
                .supplyAsync(() -> {
                    try {
                        return supplier.get();
                    } catch (Exception ex) {
                        throw new CompletionException(ex);
                    }
                }, executor)
                .orTimeout(timeout.toMillis(), TimeUnit.MILLISECONDS)
                .exceptionally(ex -> fallback);
    }

    @PreDestroy
    public void shutdown() {
        executor.shutdown();
    }
}
