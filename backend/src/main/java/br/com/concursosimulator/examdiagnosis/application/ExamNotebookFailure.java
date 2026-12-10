package br.com.concursosimulator.examdiagnosis.application;

/** Recusa de negócio no caderno de erros; nada é gravado (a transação é desfeita). */
public final class ExamNotebookFailure extends RuntimeException {
    public enum Code {
        /** Questão inexistente ou de outro dono, indistinguíveis. */
        NOT_FOUND,
        /** Letra fora das alternativas da questão. */
        INVALID_ANSWER,
        /** Questão anulada pela banca não aceita nova tentativa. */
        QUESTION_VOIDED,
        /** O mesmo {@code operationId} já registrou outra questão ou outra letra. */
        OPERATION_CONFLICT
    }

    private final Code code;

    public ExamNotebookFailure(Code code) {
        super(code.name(), null, false, false);
        this.code = code;
    }

    public Code code() {
        return code;
    }
}
