{{- define "omran.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "omran.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name (include "omran.name" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "omran.labels" -}}
app.kubernetes.io/name: {{ include "omran.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end -}}

{{- define "omran.componentLabels" -}}
{{ include "omran.labels" . }}
app.kubernetes.io/component: {{ .component | quote }}
{{- end -}}

{{- define "omran.image" -}}
{{- $reg := $.Values.global.imageRegistry -}}
{{- $tag := .component.imageTag | default $.Chart.AppVersion -}}
{{- printf "%s/%s:%s" $reg .component.image $tag -}}
{{- end -}}

{{- define "omran.secretNames" -}}
{{- printf "%s-secrets" (include "omran.fullname" .) -}}
{{- end -}}
