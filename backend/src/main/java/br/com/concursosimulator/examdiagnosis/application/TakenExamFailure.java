package br.com.concursosimulator.examdiagnosis.application;

import java.util.List;

/** Recusa de negócio da importação, sem gravação (a transação é desfeita). */
public final class TakenExamFailure extends RuntimeException {
    public enum Code {
        EXAM_ALREADY_IMPORTED,
        CATALOG_CONFLICT,
        EXAM_QUOTA_EXCEEDED
    }

    private final Code code;
    private final List<String> details;

    public TakenExamFailure(Code code, List<String> details) {
        super(code.name(), null, false, false);
        this.code = code;
        this.details = List.copyOf(details);
    }

    public Code code() {
        return code;
    }

    /** Chaves em conflito ("discipline:k" ou "subject:k"), só para {@link Code#CATALOG_CONFLICT}. */
    public List<String> details() {
        return details;
    }
}
