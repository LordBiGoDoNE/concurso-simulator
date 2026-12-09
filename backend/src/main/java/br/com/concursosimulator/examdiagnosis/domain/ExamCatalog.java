package br.com.concursosimulator.examdiagnosis.domain;

import java.util.*;

/**
 * Catálogo coerente de disciplinas e assuntos: chaves únicas, todo assunto numa disciplina declarada e
 * tópico canônico pertencente à disciplina canônica da disciplina dona.
 */
public record ExamCatalog(List<ExamDiscipline> disciplines, List<ExamSubject> subjects) {
    public static final int MAX_DISCIPLINES = 20, MAX_SUBJECTS = 200;

    public ExamCatalog {
        disciplines = List.copyOf(disciplines);
        subjects = List.copyOf(subjects);
        var byKey = new HashMap<String, ExamDiscipline>();
        for (var d : disciplines)
            if (byKey.put(d.key(), d) != null) throw new IllegalArgumentException("Disciplina repetida: " + d.key());
        var subjectKeys = new HashSet<String>();
        for (var s : subjects) {
            if (!subjectKeys.add(s.key())) throw new IllegalArgumentException("Assunto repetido: " + s.key());
            var owner = byKey.get(s.disciplineKey());
            if (owner == null) throw new IllegalArgumentException("Assunto em disciplina não declarada: " + s.key());
            if (s.canonical() != null && owner.canonical() != s.canonical().discipline())
                throw new IllegalArgumentException("Assunto canônico fora da disciplina canônica: " + s.key());
        }
    }

    public Optional<ExamSubject> subject(String key) {
        return subjects.stream().filter(s -> s.key().equals(key)).findFirst();
    }

    public Optional<ExamDiscipline> discipline(String key) {
        return disciplines.stream().filter(d -> d.key().equals(key)).findFirst();
    }
}
