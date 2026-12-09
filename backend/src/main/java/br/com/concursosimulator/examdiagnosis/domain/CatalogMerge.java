package br.com.concursosimulator.examdiagnosis.domain;

import java.util.*;

/**
 * Domain Service (D4): compara o catálogo já existente da conta com o declarado no pacote. Chave idêntica é
 * reaproveitada; chave com qualquer diferença é conflito; chaves novas são criadas.
 */
public final class CatalogMerge {
    public static final int MAX_REPORTED_CONFLICTS = 20;

    public record Result(List<ExamDiscipline> newDisciplines, List<ExamSubject> newSubjects, List<String> conflicts) {
        public Result {
            newDisciplines = List.copyOf(newDisciplines);
            newSubjects = List.copyOf(newSubjects);
            conflicts = List.copyOf(conflicts);
        }

        public boolean hasConflicts() {
            return !conflicts.isEmpty();
        }
    }

    private CatalogMerge() {}

    public static Result merge(
            Collection<ExamDiscipline> existingDisciplines,
            Collection<ExamSubject> existingSubjects,
            ExamCatalog declared) {
        var disciplines = new HashMap<String, ExamDiscipline>();
        existingDisciplines.forEach(d -> disciplines.put(d.key(), d));
        var subjects = new HashMap<String, ExamSubject>();
        existingSubjects.forEach(s -> subjects.put(s.key(), s));
        var conflicts = new TreeSet<String>();
        var newDisciplines = new ArrayList<ExamDiscipline>();
        var newSubjects = new ArrayList<ExamSubject>();
        for (var d : declared.disciplines()) {
            var current = disciplines.get(d.key());
            if (current == null) newDisciplines.add(d);
            else if (!current.equals(d)) conflicts.add("discipline:" + d.key());
        }
        for (var s : declared.subjects()) {
            var current = subjects.get(s.key());
            if (current == null) newSubjects.add(s);
            else if (!current.equals(s)) conflicts.add("subject:" + s.key());
        }
        var reported = conflicts.stream().limit(MAX_REPORTED_CONFLICTS).toList();
        return reported.isEmpty()
                ? new Result(newDisciplines, newSubjects, List.of())
                : new Result(List.of(), List.of(), reported);
    }
}
