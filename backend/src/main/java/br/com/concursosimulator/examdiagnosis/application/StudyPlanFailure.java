package br.com.concursosimulator.examdiagnosis.application;

/** Recusa do plano de estudo; nada é gravado em nenhum caso. */
public final class StudyPlanFailure extends RuntimeException {
    public enum Code {
        /** Data da prova fora de amanhã até 180 dias, ou minutos por dia fora de 30–720 em blocos de 15. */
        INVALID_INPUT,
        /** A conta não tem nenhuma prova importada. */
        NO_EXAM_DATA
    }

    private final Code code;

    public StudyPlanFailure(Code code) {
        super(code.name(), null, false, false);
        this.code = code;
    }

    public Code code() {
        return code;
    }
}
